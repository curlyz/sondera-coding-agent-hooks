import { statSync } from "node:fs";
import { join } from "node:path";
import { GraphQLError } from "graphql";
import { HOME, tilde } from "./env";
import { normalizePath } from "./projects";
import { loadRules } from "./rules";
import { readToml, serialized, writeTomlChecked, type TomlTable } from "./userfiles";

export type RuleModeName = "ACTIVE" | "MONITOR" | "OFF";
export type ModeSourceName = "DEFAULT" | "USER" | "PROJECT";
export type RuleState = {
  ruleId: string;
  mode: RuleModeName;
  source: ModeSourceName;
  locked: boolean;
  savedIn: string | null;
};

const PROJECTS_TOML = join(HOME, "projects.toml");
const REPO_TOML = join(HOME, "repo.toml");
const TO_FILE: Record<RuleModeName, string> = { ACTIVE: "enforce", MONITOR: "monitor", OFF: "off" };
const FROM_FILE: Record<string, RuleModeName> = {
  enforce: "ACTIVE",
  monitor: "MONITOR",
  off: "OFF",
};

const isTable = (v: unknown): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const sub = (t: TomlTable, key: string): TomlTable =>
  isTable(t[key]) ? (t[key] as TomlTable) : {};

function lockedIds(): Set<string> {
  const v = readToml(REPO_TOML).locked;
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
}

function modeOf(v: unknown): RuleModeName | null {
  return typeof v === "string" ? (FROM_FILE[v] ?? null) : null;
}

export function ruleStates(policies: string, projectPath?: string | null): RuleState[] {
  const path = projectPath ? normalizePath(projectPath) : null;
  const file = readToml(PROJECTS_TOML);
  const userRules = sub(sub(file, "defaults"), "rules");
  const projectTable = path ? sub(sub(sub(file, "projects"), path), "rules") : {};
  const locked = lockedIds();
  return loadRules(policies).map((r) => {
    const isLocked = locked.has(r.id);
    const project = modeOf(projectTable[r.id]);
    const user = modeOf(userRules[r.id]);
    if (isLocked)
      return {
        ruleId: r.id,
        mode: "ACTIVE",
        source: "USER",
        locked: true,
        savedIn: tilde(REPO_TOML),
      };
    if (project)
      return {
        ruleId: r.id,
        mode: project,
        source: "PROJECT",
        locked: false,
        savedIn: tilde(PROJECTS_TOML),
      };
    if (user)
      return {
        ruleId: r.id,
        mode: user,
        source: "USER",
        locked: false,
        savedIn: tilde(PROJECTS_TOML),
      };
    return { ruleId: r.id, mode: "ACTIVE", source: "DEFAULT", locked: false, savedIn: null };
  });
}

function mutateProject(path: string, change: (rules: TomlTable) => void): void {
  const file = readToml(PROJECTS_TOML);
  const projects = { ...sub(file, "projects") };
  const entry = { ...sub(projects, path) };
  const rules = { ...sub(entry, "rules") };
  change(rules);
  if (Object.keys(rules).length) entry.rules = rules;
  else delete entry.rules;
  if (Object.keys(entry).length) projects[path] = entry;
  else delete projects[path];
  const next: TomlTable = { ...file };
  if (Object.keys(projects).length) next.projects = projects;
  else delete next.projects;
  writeTomlChecked(PROJECTS_TOML, next);
}

export function setProjectRuleMode(
  policies: string,
  projectPath: string,
  ruleId: string,
  mode: RuleModeName | null,
): Promise<RuleState> {
  return serialized(() => {
    const path = normalizePath(projectPath);
    if (!loadRules(policies).some((r) => r.id === ruleId))
      throw new GraphQLError(`unknown rule: ${ruleId}`, { extensions: { code: "not-found" } });
    if (lockedIds().has(ruleId))
      throw new GraphQLError(
        `rule ${ruleId} is locked in ${tilde(REPO_TOML)} and cannot be changed per project`,
        {
          extensions: { code: "rule-locked", ruleId },
        },
      );
    mutateProject(path, (rules) => {
      if (mode === null) delete rules[ruleId];
      else rules[ruleId] = TO_FILE[mode];
    });
    return ruleStates(policies, path).find((s) => s.ruleId === ruleId)!;
  });
}

export function resetProject(policies: string, projectPath: string): Promise<RuleState[]> {
  return serialized(() => {
    const path = normalizePath(projectPath);
    const locked = lockedIds();
    mutateProject(path, (rules) => {
      for (const id of Object.keys(rules)) if (!locked.has(id)) delete rules[id];
    });
    return ruleStates(policies, path);
  });
}

const stamp = (p: string): string => {
  try {
    const st = statSync(p);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "absent";
  }
};

let indexCache: { key: string; file: TomlTable; locked: Set<string> } | null = null;

function modeIndex() {
  const key = `${stamp(PROJECTS_TOML)}|${stamp(REPO_TOML)}`;
  if (indexCache?.key !== key)
    indexCache = { key, file: readToml(PROJECTS_TOML), locked: lockedIds() };
  return indexCache;
}

/** The mode a rule has for a project, without loading the registry. Locked rules are always ACTIVE. */
export function effectiveMode(ruleId: string, projectPath: string | null): RuleModeName {
  const { file, locked } = modeIndex();
  if (locked.has(ruleId)) return "ACTIVE";
  const own = projectPath
    ? sub(sub(sub(file, "projects"), projectPath), "rules")[ruleId]
    : undefined;
  return modeOf(own) ?? modeOf(sub(sub(file, "defaults"), "rules")[ruleId]) ?? "ACTIVE";
}

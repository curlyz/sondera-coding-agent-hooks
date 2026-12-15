import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { GraphQLError } from "graphql";
import { projectStats } from "./events";
import { readToml, serialized, writeTomlChecked, type TomlTable } from "./userfiles";
import { HOME } from "./env";

export type Project = {
  path: string;
  name: string;
  kind: "git" | "jj" | "plain";
  hasSondera: boolean;
  pinned: boolean;
  lastSeen: string | null;
  runs: number;
  denies: number;
};

const DASHBOARD_TOML = join(HOME, "dashboard.toml");
const DEFAULT_ROOT = join(homedir(), "usr");
const MAX_DEPTH = 3;
const MAX_DIRS = 20_000;
const SKIP = new Set(["node_modules", ".ws", "target"]);
const TTL_MS = 5000;

type Found = { path: string; kind: Project["kind"]; hasSondera: boolean };

type DashboardConfig = { roots: string[]; pinned: string[] };

export function readDashboardConfig(): DashboardConfig {
  const t = readToml(DASHBOARD_TOML);
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  const roots = list(t.roots);
  return { roots: roots.length ? roots : [DEFAULT_ROOT], pinned: list(t.pinned) };
}

function writeDashboardConfig(c: DashboardConfig): void {
  const existing = readToml(DASHBOARD_TOML);
  const next: TomlTable = { ...existing, roots: c.roots, pinned: c.pinned };
  writeTomlChecked(DASHBOARD_TOML, next);
  invalidateProjects();
}

function markersOf(names: Set<string>): Found["kind"] | null {
  if (names.has(".jj")) return "jj";
  if (names.has(".git")) return "git";
  return names.has(".sondera") ? "plain" : null;
}

function discoverUncached(roots: string[]): Map<string, Found> {
  const found = new Map<string, Found>();
  let visited = 0;
  const visit = (dir: string, depth: number): void => {
    if (++visited > MAX_DIRS) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const names = new Set(entries.map((e) => e.name));
    const kind = markersOf(names);
    if (kind) found.set(dir, { path: dir, kind, hasSondera: names.has(".sondera") });
    if (depth >= MAX_DEPTH) return;
    for (const e of entries) {
      // Dirent.isDirectory() is false for symlinks, so a link is never followed out of the root.
      if (!e.isDirectory() || SKIP.has(e.name) || e.name.startsWith(".")) continue;
      visit(join(dir, e.name), depth + 1);
    }
  };
  for (const root of roots) {
    try {
      if (statSync(root).isDirectory()) visit(resolve(root), 0);
    } catch {
      // a missing root is skipped
    }
  }
  return found;
}

let cache: { at: number; found: Map<string, Found> } | null = null;

export function invalidateProjects(): void {
  cache = null;
}

function discovered(): Map<string, Found> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.found;
  const found = discoverUncached(readDashboardConfig().roots);
  cache = { at: Date.now(), found };
  return found;
}

const climbCache = new Map<string, string>();

/** The project a directory belongs to: the longest discovered project containing it, else its nearest marker ancestor, else itself. */
export function resolveProject(dir: string): string {
  const d = resolve(dir);
  let best: string | null = null;
  for (const p of discovered().keys()) {
    if ((d === p || d.startsWith(p + sep)) && (!best || p.length > best.length)) best = p;
  }
  if (best) return best;
  const hit = climbCache.get(d);
  if (hit) return hit;
  let cur = d;
  let result = d;
  while (cur !== dirname(cur)) {
    if (cur === homedir()) break;
    try {
      if (markersOf(new Set(readdirSync(cur)))) {
        result = cur;
        break;
      }
    } catch {
      // unreadable or missing: keep climbing
    }
    cur = dirname(cur);
  }
  climbCache.set(d, result);
  return result;
}

function describe(path: string): Found {
  const known = discovered().get(path);
  if (known) return known;
  let kind: Found["kind"] = "plain";
  let hasSondera = false;
  try {
    const names = new Set(readdirSync(path));
    kind = markersOf(names) ?? "plain";
    hasSondera = names.has(".sondera");
  } catch {
    // a directory that no longer exists is still listed as plain when events mention it
  }
  return { path, kind, hasSondera };
}

export function listProjects(search?: string | null): Project[] {
  const cfg = readDashboardConfig();
  const stats = projectStats();
  const paths = new Set<string>([...discovered().keys(), ...stats.keys()]);
  for (const p of cfg.pinned) if (existsSync(p)) paths.add(p);
  const needle = search?.trim().toLowerCase();
  const out: Project[] = [];
  for (const path of paths) {
    const name = basename(path) || path;
    if (needle && !`${name} ${path}`.toLowerCase().includes(needle)) continue;
    const f = describe(path);
    const s = stats.get(path);
    out.push({
      path,
      name,
      kind: f.kind,
      hasSondera: f.hasSondera,
      pinned: cfg.pinned.includes(path),
      lastSeen: s?.lastSeen ?? null,
      runs: s?.runs ?? 0,
      denies: s?.denies ?? 0,
    });
  }
  return out.sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "") ||
      a.name.localeCompare(b.name),
  );
}

export const getProject = (path: string): Project | null =>
  listProjects().find((p) => p.path === normalizePath(path)) ?? null;

export function normalizePath(p: string): string {
  if (typeof p !== "string" || !p || p.includes("\0") || !isAbsolute(p))
    throw new GraphQLError("path must be an absolute directory path", {
      extensions: { code: "bad-request" },
    });
  return resolve(p);
}

function requireDirectory(p: string): string {
  const path = normalizePath(p);
  let real: string;
  try {
    real = realpathSync(path);
    if (!statSync(real).isDirectory()) throw new Error("not a directory");
  } catch {
    throw new GraphQLError(`not a directory: ${path}`, { extensions: { code: "not-found" } });
  }
  return path;
}

export function pinProject(p: string, pinned: boolean): Promise<Project> {
  return serialized(() => {
    const path = requireDirectory(p);
    const cfg = readDashboardConfig();
    const set = new Set(cfg.pinned);
    if (pinned) set.add(path);
    else set.delete(path);
    writeDashboardConfig({ roots: cfg.roots, pinned: [...set].sort() });
    return getProject(path) ?? { ...describeFallback(path), pinned };
  });
}

function describeFallback(path: string): Project {
  const f = describe(path);
  return {
    path,
    name: basename(path),
    kind: f.kind,
    hasSondera: f.hasSondera,
    pinned: false,
    lastSeen: null,
    runs: 0,
    denies: 0,
  };
}

export function addProjectRoot(p: string): Promise<string[]> {
  return serialized(() => {
    const path = requireDirectory(p);
    if (path === "/" || path === homedir())
      throw new GraphQLError("refusing a root that broad", { extensions: { code: "bad-request" } });
    const cfg = readDashboardConfig();
    const roots = cfg.roots.includes(path) ? cfg.roots : [...cfg.roots, path];
    writeDashboardConfig({ roots, pinned: cfg.pinned });
    return roots;
  });
}

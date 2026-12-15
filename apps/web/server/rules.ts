import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parse } from "yaml";

export type RuleSummary = {
  id: string;
  description: string;
  effect: "forbid" | "permit";
  actions: string[];
  file: string;
  layout: "flat" | "folder";
  scenarioCount: number;
  realCount: number;
  draftCount: number;
  todoCount: number;
  hasDoc: boolean;
  needs: string[];
};

export type RuleDetail = RuleSummary & {
  source: string;
  mdx: string | null;
  scenarios: { file: string; text: string }[];
  /** absolute rule folder; never serialized */
  dir?: string;
};

const STATEMENT = /((?:@[A-Za-z_]+\s*\(\s*"(?:[^"\\]|\\.)*"\s*\)\s*)*)(forbid|permit)\s*\(/g;
const ANNOTATION = /@([A-Za-z_]+)\s*\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g;

function walk(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".cedar")) out.push(full);
  }
}

function actionsOf(body: string): string[] {
  const head = body.slice(0, body.search(/\)\s*(when|unless|;)/) + 1 || body.length);
  const found = new Set<string>();
  for (const m of head.matchAll(/action\s*==\s*[\w:]*::"(\w+)"/g)) found.add(m[1]!);
  for (const m of head.matchAll(/action\s+in\s*\[([^\]]*)\]/g)) {
    for (const a of m[1]!.matchAll(/"(\w+)"/g)) found.add(a[1]!);
  }
  return found.size ? [...found] : ["*"];
}

function testFiles(dir: string): { file: string; text: string }[] {
  const tests = join(dir, "tests");
  if (!existsSync(tests)) return [];
  return readdirSync(tests)
    .filter((n) => /\.ya?ml$/.test(n))
    .sort()
    .map((n) => ({ file: n, text: readFileSync(join(tests, n), "utf8") }));
}

function countScenarios(items: { text: string }[]) {
  let real = 0;
  let draft = 0;
  let todo = 0;
  for (const it of items) {
    let s: Record<string, unknown> = {};
    try {
      s = (parse(it.text) ?? {}) as Record<string, unknown>;
    } catch {
      // an unparseable scenario counts as a draft: it proves nothing yet
    }
    if (s.draft === true || !(s.event || s.steps)) draft++;
    else real++;
    if (s.todo) todo++;
  }
  return { real, draft, todo };
}

function needsOf(dir: string, base: string, mdx: string | null): string[] {
  let raw: unknown;
  try {
    const ry = join(dir, "rule.yaml");
    if (existsSync(ry)) raw = (parse(readFileSync(ry, "utf8")) as { needs?: unknown } | null)?.needs;
    else {
      const fm = /^---\n([\s\S]*?)\n---/.exec(mdx ?? "");
      if (fm) raw = (parse(fm[1]!) as { needs?: unknown } | null)?.needs;
    }
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : raw && typeof raw === "object" ? Object.keys(raw) : [];
  return list.map(String);
}

const TTL_MS = 2000;
const cache = new Map<string, { at: number; rules: RuleDetail[] }>();

export function loadRules(policiesDir: string): RuleDetail[] {
  const hit = cache.get(policiesDir);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rules;
  const rules = readRules(policiesDir);
  cache.set(policiesDir, { at: Date.now(), rules });
  return rules;
}

function readRules(policiesDir: string): RuleDetail[] {
  const root = join(policiesDir, "cedar");
  const files: string[] = [];
  walk(root, files);
  const rules: RuleDetail[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const starts = [...text.matchAll(STATEMENT)];
    const base = basename(file, ".cedar");
    const folder = basename(dirname(file)) === base && dirname(file) !== root;
    starts.forEach((m, i) => {
      const end = i + 1 < starts.length ? starts[i + 1]!.index! : text.length;
      const chunk = text.slice(m.index!, end);
      const source = chunk.slice(0, chunk.lastIndexOf(";") + 1).trim();
      const ann: Record<string, string> = {};
      for (const a of m[1]!.matchAll(ANNOTATION)) ann[a[1]!] = a[2]!;
      const id = ann.id ?? (starts.length > 1 ? `${base}-${i + 1}` : base);
      const mdxPath = join(dirname(file), `${base}.mdx`);
      const scenarios = folder ? testFiles(dirname(file)) : [];
      const counts = countScenarios(scenarios);
      const mdx = existsSync(mdxPath) ? readFileSync(mdxPath, "utf8") : null;
      rules.push({
        id,
        description: ann.description ?? "",
        effect: m[2] as "forbid" | "permit",
        actions: actionsOf(source.slice(source.indexOf("("))),
        file: file.slice(root.length + 1),
        layout: folder ? "folder" : "flat",
        scenarioCount: scenarios.length,
        realCount: counts.real,
        draftCount: counts.draft,
        todoCount: counts.todo,
        hasDoc: mdx !== null,
        needs: folder ? needsOf(dirname(file), base, mdx) : [],
        source,
        mdx,
        scenarios,
        dir: folder ? dirname(file) : undefined,
      });
    });
  }
  return rules;
}

export function summarize(r: RuleDetail): RuleSummary {
  const { source: _s, mdx: _m, scenarios: _c, dir: _d, ...rest } = r;
  return rest;
}

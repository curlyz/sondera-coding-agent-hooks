import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";

export type RuleSummary = {
  id: string;
  description: string;
  effect: "forbid" | "permit";
  actions: string[];
  file: string;
  /** how this rule was found: a metadata.yaml pointer, a rule folder, or a bare cedar file */
  layout: "metadata" | "folder" | "flat";
  /** folder segments between cedar/ and the rule folder; any depth */
  category: string[];
  title: string;
  severity: string | null;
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

export type Registry = {
  /** metadata: every rule came from metadata.yaml; folder: legacy folder walk (no metadata.yaml found) */
  layout: "metadata" | "folder";
  metadataFiles: number;
  rules: RuleDetail[];
  warnings: string[];
};

const STATEMENT = /((?:@[A-Za-z_]+\s*\(\s*"(?:[^"\\]|\\.)*"\s*\)\s*)*)(forbid|permit)\s*\(/g;
const ANNOTATION = /@([A-Za-z_]+)\s*\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist"]);

function walk(dir: string, match: (name: string) => boolean, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, match, out);
    else if (match(name)) out.push(full);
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

function frontmatter(mdx: string | null): Record<string, unknown> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(mdx ?? "");
  if (!m) return {};
  try {
    return (parse(m[1]!) as Record<string, unknown> | null) ?? {};
  } catch {
    return {};
  }
}

function toList(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? [raw]
      : raw && typeof raw === "object"
        ? Object.keys(raw)
        : [];
  return list.map(String);
}

function needsOf(dir: string, mdx: string | null): string[] {
  try {
    const ry = join(dir, "rule.yaml");
    if (existsSync(ry))
      return toList((parse(readFileSync(ry, "utf8")) as { needs?: unknown } | null)?.needs);
  } catch {
    return [];
  }
  return toList(frontmatter(mdx).needs);
}

function readCedar(text: string, fallbackId: string) {
  const m = [...text.matchAll(STATEMENT)][0];
  if (!m)
    return {
      id: fallbackId,
      description: "",
      effect: "forbid" as const,
      actions: ["*"],
      source: text.trim(),
    };
  const chunk = text.slice(m.index!);
  const source = chunk.slice(0, chunk.lastIndexOf(";") + 1).trim();
  const ann: Record<string, string> = {};
  for (const a of m[1]!.matchAll(ANNOTATION)) ann[a[1]!] = a[2]!;
  return {
    id: ann.id ?? fallbackId,
    description: ann.description ?? "",
    effect: m[2] as "forbid" | "permit",
    actions: actionsOf(source.slice(source.indexOf("("))),
    source,
  };
}

/** Folder segments above the rule folder, relative to cedar/ (or the policies root). */
function categoryOf(ruleDir: string, policiesDir: string): string[] {
  const cedarRoot = join(policiesDir, "cedar");
  const base =
    ruleDir === cedarRoot || ruleDir.startsWith(cedarRoot + sep) ? cedarRoot : policiesDir;
  return relative(base, ruleDir).split(sep).filter(Boolean).slice(0, -1);
}

/** Resolves a metadata pointer; a pointer that leaves the policies tree is rejected. */
function pointer(metaDir: string, policiesDir: string, rel: unknown): string | null {
  if (typeof rel !== "string" || !rel) return null;
  const abs = resolve(metaDir, rel);
  return abs === policiesDir || abs.startsWith(policiesDir + sep) ? abs : null;
}

function expandTests(
  metaDir: string,
  policiesDir: string,
  raw: unknown,
  warnings: string[],
  id: string,
): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const entry of toList(raw)) {
    const abs = pointer(metaDir, policiesDir, entry);
    if (!abs) {
      warnings.push(`${id}: test pointer "${entry}" leaves the policies tree`);
      continue;
    }
    const hits = /[*?[{]/.test(entry)
      ? [...new Bun.Glob(relative(metaDir, abs)).scanSync({ cwd: metaDir, absolute: true })].sort()
      : [abs];
    if (!hits.length) warnings.push(`${id}: test pattern "${entry}" matched nothing`);
    for (const h of hits) {
      if (existsSync(h)) out.push({ file: basename(h), text: readFileSync(h, "utf8") });
      else warnings.push(`${id}: test file "${entry}" does not exist`);
    }
  }
  return out;
}

function readMetadataRules(policiesDir: string, files: string[], warnings: string[]): RuleDetail[] {
  const rules: RuleDetail[] = [];
  for (const metaFile of files) {
    const metaDir = dirname(metaFile);
    let meta: Record<string, unknown>;
    try {
      meta = (parse(readFileSync(metaFile, "utf8")) as Record<string, unknown> | null) ?? {};
    } catch (e) {
      warnings.push(
        `${relative(policiesDir, metaFile)}: invalid YAML (${(e as Error).message.split("\n")[0]})`,
      );
      continue;
    }
    if (meta.kind === "root") continue;
    const cedarPath = pointer(metaDir, policiesDir, meta.cedar);
    const where = relative(policiesDir, metaFile);
    if (!cedarPath || !existsSync(cedarPath)) {
      warnings.push(
        `${where}: cedar pointer "${String(meta.cedar)}" is missing or outside the tree`,
      );
      continue;
    }
    const cedar = readCedar(
      readFileSync(cedarPath, "utf8"),
      String(meta.id ?? basename(cedarPath, ".cedar")),
    );
    const id = typeof meta.id === "string" ? meta.id : cedar.id;
    const docPath = pointer(metaDir, policiesDir, meta.doc);
    const mdx = docPath && existsSync(docPath) ? readFileSync(docPath, "utf8") : null;
    if (meta.doc && !mdx) warnings.push(`${id}: doc pointer "${String(meta.doc)}" does not exist`);
    const scenarios = expandTests(metaDir, policiesDir, meta.tests, warnings, id);
    const counts = countScenarios(scenarios);
    const fm = frontmatter(mdx);
    rules.push({
      id,
      description: cedar.description,
      effect: meta.effect === "permit" || meta.effect === "forbid" ? meta.effect : cedar.effect,
      actions:
        Array.isArray(meta.actions) && meta.actions.length
          ? meta.actions.map(String)
          : cedar.actions,
      file: relative(policiesDir, cedarPath),
      layout: "metadata",
      category: categoryOf(metaDir, policiesDir),
      title:
        typeof meta.title === "string" && meta.title
          ? meta.title
          : typeof fm.title === "string" && fm.title
            ? fm.title
            : id,
      severity:
        typeof meta.severity === "string"
          ? meta.severity
          : typeof fm.severity === "string"
            ? fm.severity
            : null,
      scenarioCount: scenarios.length,
      realCount: counts.real,
      draftCount: counts.draft,
      todoCount: counts.todo,
      hasDoc: mdx !== null,
      needs: meta.needs !== undefined ? toList(meta.needs) : needsOf(metaDir, mdx),
      source: cedar.source,
      mdx,
      scenarios,
      dir: metaDir,
    });
  }
  return rules;
}

/** Legacy walk used while metadata.yaml files are missing: any depth, `<id>/<id>.cedar` folders or bare files. */
function readFolderRules(policiesDir: string): RuleDetail[] {
  const root = join(policiesDir, "cedar");
  const files: string[] = [];
  walk(root, (n) => n.endsWith(".cedar"), files);
  const rules: RuleDetail[] = [];
  for (const file of files) {
    const base = basename(file, ".cedar");
    if (base === "base") continue;
    const text = readFileSync(file, "utf8");
    const starts = [...text.matchAll(STATEMENT)];
    const folder = basename(dirname(file)) === base && dirname(file) !== root;
    starts.forEach((m, i) => {
      const end = i + 1 < starts.length ? starts[i + 1]!.index! : text.length;
      const chunk = text.slice(m.index!, end);
      const cedar = readCedar(chunk, starts.length > 1 ? `${base}-${i + 1}` : base);
      const mdxPath = join(dirname(file), `${base}.mdx`);
      const mdx = existsSync(mdxPath) ? readFileSync(mdxPath, "utf8") : null;
      const scenarios = folder ? testFiles(dirname(file)) : [];
      const counts = countScenarios(scenarios);
      const fm = frontmatter(mdx);
      const rel = dirname(file)
        .slice(root.length + 1)
        .split(/[\\/]/)
        .filter(Boolean);
      rules.push({
        id: cedar.id,
        description: cedar.description,
        effect: cedar.effect,
        actions: cedar.actions,
        file: file.slice(root.length + 1),
        layout: folder ? "folder" : "flat",
        category: folder ? rel.slice(0, -1) : rel,
        title: typeof fm.title === "string" && fm.title ? fm.title : cedar.id,
        severity: typeof fm.severity === "string" ? fm.severity : null,
        scenarioCount: scenarios.length,
        realCount: counts.real,
        draftCount: counts.draft,
        todoCount: counts.todo,
        hasDoc: mdx !== null,
        needs: folder ? needsOf(dirname(file), mdx) : [],
        source: cedar.source,
        mdx,
        scenarios,
        dir: folder ? dirname(file) : undefined,
      });
    });
  }
  return rules;
}

const TTL_MS = 2000;
const cache = new Map<string, { at: number; registry: Registry }>();

/** Walks `metadata.yaml` files and follows their pointers; falls back to the folder layout when there are none. */
export function loadRegistry(policiesDir: string, force = false): Registry {
  const hit = cache.get(policiesDir);
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.registry;
  const files: string[] = [];
  walk(policiesDir, (n) => n === "metadata.yaml", files);
  const warnings: string[] = [];
  const fromMeta = readMetadataRules(policiesDir, files, warnings);
  const registry: Registry = fromMeta.length
    ? { layout: "metadata", metadataFiles: files.length, rules: fromMeta, warnings }
    : {
        layout: "folder",
        metadataFiles: files.length,
        rules: readFolderRules(policiesDir),
        warnings,
      };
  cache.set(policiesDir, { at: Date.now(), registry });
  return registry;
}

export const loadRules = (policiesDir: string): RuleDetail[] => loadRegistry(policiesDir).rules;

export function summarize(r: RuleDetail): RuleSummary {
  const { source: _s, mdx: _m, scenarios: _c, dir: _d, ...rest } = r;
  return rest;
}

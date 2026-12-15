import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export type RuleSummary = {
  id: string;
  description: string;
  effect: "forbid" | "permit";
  actions: string[];
  file: string;
  layout: "flat" | "folder";
  scenarioCount: number;
  hasDoc: boolean;
};

export type RuleDetail = RuleSummary & {
  source: string;
  mdx: string | null;
  scenarios: { file: string; text: string }[];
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

export function loadRules(home: string): RuleDetail[] {
  const root = join(home, "policies", "cedar");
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
      rules.push({
        id,
        description: ann.description ?? "",
        effect: m[2] as "forbid" | "permit",
        actions: actionsOf(source.slice(source.indexOf("("))),
        file: file.slice(root.length + 1),
        layout: folder ? "folder" : "flat",
        scenarioCount: scenarios.length,
        hasDoc: existsSync(mdxPath),
        source,
        mdx: existsSync(mdxPath) ? readFileSync(mdxPath, "utf8") : null,
        scenarios,
      });
    });
  }
  return rules;
}

export function summarize(r: RuleDetail): RuleSummary {
  const { source: _s, mdx: _m, scenarios: _c, ...rest } = r;
  return rest;
}

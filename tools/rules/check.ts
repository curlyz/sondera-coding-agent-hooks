import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import YAML from "yaml";
import { parseCedar } from "./cedar.ts";
import { BASELINE_FILE, CEDAR_DIR, REPO, SUITE_DIR, countCedar, walk } from "./paths.ts";
import { decisionsOf, ruleMetaSchema, scenarioSchema } from "./schema.ts";

export function check(): number {
  const errors: string[] = [];
  const rel = (p: string) => relative(REPO, p);
  const err = (p: string, line: number, msg: string) => errors.push(`${rel(p)}:${line}: ${msg}`);

  const entries = readdirSync(CEDAR_DIR, { withFileTypes: true });
  for (const e of entries) {
    if (e.isFile() && e.name.endsWith(".cedar") && e.name !== "base.cedar") err(join(CEDAR_DIR, e.name), 1, "flat rule file; run `migrate`");
    if (e.isDirectory() && !existsSync(join(CEDAR_DIR, e.name, `${e.name}.cedar`))) err(join(CEDAR_DIR, e.name, `${e.name}.cedar`), 1, "missing policy file named after folder");
  }

  const readScenario = (path: string) => {
    let doc: unknown;
    try {
      doc = YAML.parse(readFileSync(path, "utf8"));
    } catch (x) {
      err(path, 1, `invalid YAML: ${(x as Error).message.split("\n")[0]}`);
      return null;
    }
    const r = scenarioSchema.safeParse(doc);
    if (!r.success) {
      for (const i of r.error.issues) err(path, 1, `schema: ${i.path.join(".") || "(root)"}: ${i.message}`);
      return null;
    }
    return r.data;
  };

  let real = 0, onlyDraft = 0, none = 0, rules = 0, stubs = 0;
  for (const e of entries.filter((x) => x.isDirectory())) {
    const id = e.name;
    const dir = join(CEDAR_DIR, id);
    const cedar = join(dir, `${id}.cedar`);
    rules++;
    if (existsSync(cedar)) {
      const p = parseCedar(readFileSync(cedar, "utf8"));
      if (p.policyCount !== 1) err(cedar, 1, `expected exactly one policy, found ${p.policyCount}`);
      if (!p.annotations.id) err(cedar, 1, "missing @id");
      else if (p.annotations.id !== id) err(cedar, p.idLine, `@id "${p.annotations.id}" does not match folder/file "${id}"`);
    }
    const mdx = join(dir, `${id}.mdx`);
    if (!existsSync(mdx)) err(mdx, 1, "missing explanation mdx");
    else {
      const t = readFileSync(mdx, "utf8");
      const fm = /^---\n([\s\S]*?)\n---/.exec(t);
      if (!fm) err(mdx, 1, "missing frontmatter");
      else {
        try {
          const f = YAML.parse(fm[1]) as { id?: string };
          if (f?.id !== id) err(mdx, 2, `frontmatter id "${f?.id}" does not match "${id}"`);
        } catch (x) {
          err(mdx, 1, `invalid frontmatter YAML: ${(x as Error).message.split("\n")[0]}`);
        }
      }
    }
    const ry = join(dir, "rule.yaml");
    if (existsSync(ry)) {
      try {
        const r = ruleMetaSchema.safeParse(YAML.parse(readFileSync(ry, "utf8")) ?? {});
        if (!r.success) for (const i of r.error.issues) err(ry, 1, `schema: ${i.path.join(".")}: ${i.message}`);
      } catch (x) {
        err(ry, 1, `invalid YAML: ${(x as Error).message.split("\n")[0]}`);
      }
    }
    const tdir = join(dir, "tests");
    const files = existsSync(tdir) ? readdirSync(tdir).filter((f) => f.endsWith(".yaml")) : [];
    const stats = { deny: 0, allow: 0, denyReal: 0, allowReal: 0, any: 0, realAny: 0 };
    let stub = false;
    for (const f of files) {
      const s = readScenario(join(tdir, f));
      if (!s) continue;
      stats.any++;
      if (s.todo && f.startsWith("todo-")) stub = true;
      const ds = decisionsOf(s);
      const isReal = !s.draft;
      if (isReal) stats.realAny++;
      if (ds.includes("Deny")) (stats.deny++, isReal && stats.denyReal++);
      if (ds.includes("Allow")) (stats.allow++, isReal && stats.allowReal++);
    }
    if (!stats.deny) err(tdir, 1, "no deny scenario");
    if (!stats.allow) err(tdir, 1, "no allow scenario");
    if (stats.realAny) real++;
    else if (stats.any) onlyDraft++;
    else none++;
    if (stub) stubs++;
  }

  if (existsSync(SUITE_DIR))
    for (const f of walk(SUITE_DIR).filter((p) => p.endsWith(".yaml"))) readScenario(f);

  const total = countCedar();
  const expected = existsSync(BASELINE_FILE) ? (JSON.parse(readFileSync(BASELINE_FILE, "utf8")).cedarFiles as number) : null;
  if (expected === null) err(BASELINE_FILE, 1, "baseline.json missing; run `migrate` on the flat layout first");
  else if (total !== expected) err(CEDAR_DIR, 1, `found ${total} .cedar files, baseline is ${expected}`);
  if (!existsSync(join(CEDAR_DIR, "base.cedar"))) err(join(CEDAR_DIR, "base.cedar"), 1, "missing root base.cedar");

  for (const m of errors) console.error(m);
  console.log(`rules: ${rules}  with real scenarios: ${real}  only draft: ${onlyDraft} (of which todo stubs: ${stubs})  no scenarios: ${none}`);
  console.log(`.cedar files: ${total} (baseline ${expected ?? "?"})  violations: ${errors.length}`);
  return errors.length ? 1 : 0;
}

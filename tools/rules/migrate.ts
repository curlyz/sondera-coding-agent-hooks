import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";
import { derive, globMatch, parseCedar, type Field } from "./cedar.ts";
import { BASELINE_FILE, CEDAR_DIR, countCedar } from "./paths.ts";

const MAX_DENY = 6;

const dump = (v: unknown) => YAML.stringify(v, { lineWidth: 0 });
const write = (p: string, s: string) => {
  if (!existsSync(p)) writeFileSync(p, s);
};
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36)
    .replace(/-$/, "");

type Ev = { tool: string; input: Record<string, unknown> };

function eventFor(actions: string[], v: Partial<Record<Field, string>>, variant: "deny" | "allow"): Ev | null {
  const a = actions[0];
  if (actions.length === 1 && a === "ShellCommand" && v.command !== undefined) return { tool: "Bash", input: { command: v.command } };
  if (actions.length === 1 && a === "FileDelete" && v.path !== undefined) return { tool: "Bash", input: { command: `rm ${v.path}` } };
  if (actions.length === 1 && a === "FileRead" && v.path !== undefined) return { tool: "Read", input: { file_path: v.path } };
  if (actions.length === 1 && a === "Prompt" && v.prompt !== undefined) return { tool: "Prompt", input: { prompt: v.prompt } };
  if (actions.length === 1 && a === "WebFetch" && v.host !== undefined) return { tool: "WebFetch", input: { url: `https://${v.host}/` } };
  if (actions.includes("FileWrite") && v.path !== undefined) {
    const edit = variant === "allow" && actions.includes("FileEdit");
    return edit
      ? { tool: "Edit", input: { file_path: v.path, old_string: "old text", new_string: "new text" } }
      : { tool: "Write", input: { file_path: v.path, content: "demo content" } };
  }
  if (actions.includes("FileEdit") && v.path !== undefined)
    return { tool: "Edit", input: { file_path: v.path, old_string: "old text", new_string: "new text" } };
  return null;
}

function nearMiss(actions: string[], v: Partial<Record<Field, string>>, all: Partial<Record<Field, import("./cedar.ts").Part[][]>>): Partial<Record<Field, string>> | null {
  const prog = (v.command ?? "").split(/\s+/)[0] || "echo";
  const cands: Partial<Record<Field, string>>[] = [
    { command: `${prog} /tmp/demo/unrelated.txt`, path: "/tmp/demo/notes.txt", prompt: "please summarize the readme", host: "example.com" },
    { command: `${prog} --help`, path: "/tmp/demo/readme.md", prompt: "what is the weather", host: "example.org" },
    { command: "echo hello", path: "/tmp/demo/main.rs", prompt: "hello", host: "example.net" },
  ];
  for (const c of cands) {
    const ok = (Object.keys(v) as Field[]).every((f) => c[f] !== undefined && !(all[f] ?? []).some((p) => globMatch(p, c[f]!)));
    if (ok) return Object.fromEntries((Object.keys(v) as Field[]).map((f) => [f, c[f]!]));
  }
  return null;
}

function humanize(id: string) {
  const w = id.replace(/^(forbid|lol-forbid|ifc-forbid)-/, "").replace(/-/g, " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function scaffoldMdx(id: string, desc: string, actions: string[]): string {
  const [what, ...rest] = desc.split(/\s+[—-]\s+/);
  const why = rest.join(" - ").trim();
  const q = (s: string) => JSON.stringify(s);
  return `---
id: ${id}
title: ${q(humanize(id))}
effect: forbid
actions: [${actions.join(", ")}]
draft: true
---

# ${humanize(id)}

## What it blocks

${what.trim() || "TODO: describe what this rule blocks."}

## Why

${why ? why.charAt(0).toUpperCase() + why.slice(1) : "TODO: say why this matters."}

## How it decides

<Cedar/>

## Scenarios

<Scenarios/>

## Known gaps

TODO: list what this rule does not catch.
`;
}

export function migrate(): void {
  const entries = readdirSync(CEDAR_DIR, { withFileTypes: true });
  if (!existsSync(BASELINE_FILE)) {
    writeFileSync(BASELINE_FILE, JSON.stringify({ cedarFiles: countCedar(), note: "recursive *.cedar count before migration (rules + base.cedar)" }, null, 2) + "\n");
  }
  const flat = entries.filter((e) => e.isFile() && e.name.endsWith(".cedar") && e.name !== "base.cedar").map((e) => e.name);
  const folders = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  const ids = [...new Set([...flat.map((n) => n.slice(0, -6)), ...folders])].sort();
  let moved = 0;
  let created = 0;
  for (const id of ids) {
    const dir = join(CEDAR_DIR, id);
    mkdirSync(join(dir, "tests"), { recursive: true });
    const flatPath = join(CEDAR_DIR, `${id}.cedar`);
    const target = join(dir, `${id}.cedar`);
    if (existsSync(flatPath)) {
      if (existsSync(target)) throw new Error(`${target} already exists; refusing to overwrite`);
      renameSync(flatPath, target);
      moved++;
    }
    if (!existsSync(target)) continue;
    const text = readFileSync(target, "utf8");
    const p = parseCedar(text);
    const desc = p.annotations.description ?? "";
    if (!existsSync(join(dir, `${id}.mdx`))) created++;
    write(join(dir, `${id}.mdx`), scaffoldMdx(id, desc, p.actions));
    const hasTests = readdirSync(join(dir, "tests")).some((f) => f.endsWith(".yaml"));
    if (hasTests) continue;
    const d = derive(p.clauses);
    const denies: { name: string; ev: Ev; v: Partial<Record<Field, string>> }[] = [];
    for (const g of d.groups) {
      const ev = eventFor(p.actions, g.values, "deny");
      if (ev) denies.push({ name: g.pattern, ev, v: g.values });
      if (denies.length >= MAX_DENY) break;
    }
    const note = [d.opaque ? "policy also reads signature/label/parse context; confirm each expectation against the engine" : "", d.unless ? "policy has an unless clause; check it does not exempt this event" : ""].filter(Boolean).join("; ");
    const todo = note ? { todo: note } : {};
    const nm = denies.length ? nearMiss(p.actions, denies[0].v, d.allPatterns) : null;
    const allowEv = nm ? eventFor(p.actions, nm, "allow") : null;
    if (!denies.length || !nm || !allowEv) {
      const placeholder = (variant: string) => ({
        name: `${variant}: TODO supply a real scenario for ${id}`,
        draft: true,
        todo: `${p.actions.join("/") || "action"} rule depends on signature, label, parse or output context that cannot be derived from patterns; a human must supply the event${variant === "deny" ? " that triggers it and any state/models it needs" : " that must pass"}.`,
        event: { tool: "Bash", input: { command: "TODO" } },
        expect: variant === "deny" ? { decision: "Deny", policies: [id] } : { decision: "Allow" },
      });
      write(join(dir, "tests", "todo-deny.yaml"), dump(placeholder("deny")));
      write(join(dir, "tests", "todo-allow.yaml"), dump(placeholder("allow")));
      continue;
    }
    denies.forEach((x, i) => {
      write(
        join(dir, "tests", `deny-${String(i + 1).padStart(2, "0")}-${slug(JSON.stringify(Object.values(x.v)[0]) ) || "case"}.yaml`),
        dump({ name: `denies ${x.name}`, draft: true, ...todo, event: x.ev, expect: { decision: "Deny", policies: [id] } }),
      );
    });
    write(join(dir, "tests", "allow-near-miss.yaml"), dump({ name: "allows an unrelated target", draft: true, ...todo, event: allowEv, expect: { decision: "Allow" } }));
  }
  console.log(`migrate: ${ids.length} rule folders, ${moved} files moved, ${created} mdx scaffolded`);
}

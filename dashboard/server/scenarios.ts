import { parse } from "yaml";

export type Kind = "DENY" | "ALLOW" | "GAP";

export type ScenarioView = {
  file: string;
  name: string | null;
  kind: Kind;
  draft: boolean;
  todo: string | null;
  why: string | null;
  event: unknown;
  steps: unknown;
  expect: unknown;
  expected: string | null;
  text: string;
  sourceYaml: string;
};

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const decisionOf = (e: unknown): string | null => (isObj(e) ? str(e.decision) : null);

export function parseScenario(file: string, text: string): ScenarioView {
  let s: Obj = {};
  let broken = false;
  try {
    const doc = parse(text);
    if (isObj(doc)) s = doc;
  } catch {
    broken = true;
  }
  const steps = Array.isArray(s.steps) ? (s.steps as unknown[]) : null;
  const first = steps && isObj(steps[0]) ? steps[0] : null;
  const last = steps && isObj(steps[steps.length - 1]) ? (steps[steps.length - 1] as Obj) : null;
  const expected = decisionOf(s.expect) ?? decisionOf(first?.expect);
  const final = decisionOf(s.expect) ?? decisionOf(last?.expect) ?? expected;
  const stem = file.replace(/[.]ya?ml$/, "").toLowerCase();
  const gap = s.gap === true || s.kind === "gap" || stem.split("-").includes("gap");
  const kind: Kind = gap ? "GAP" : final === "Allow" ? "ALLOW" : "DENY";
  return {
    file,
    name: str(s.name),
    kind,
    draft: broken || s.draft === true || !(s.event || s.steps),
    todo: str(s.todo),
    why: str(s.why),
    event: s.event ?? first?.event ?? null,
    steps,
    expect: s.expect ?? first?.expect ?? null,
    expected,
    text,
    sourceYaml: text,
  };
}

export function countKinds(items: ScenarioView[]) {
  const n = (f: (s: ScenarioView) => boolean) => items.filter(f).length;
  return {
    deny: n((s) => s.kind === "DENY"),
    allow: n((s) => s.kind === "ALLOW"),
    gap: n((s) => s.kind === "GAP"),
    draft: n((s) => s.draft),
    todo: n((s) => s.todo !== null),
    total: items.length,
  };
}

export type TagBlock =
  | { kind: "cedar" }
  | { kind: "scenarios" }
  | { kind: "scenario"; name: string }
  | { kind: "trace"; scenario: string };

const TAG =
  /^<(Cedar|Scenarios|Scenario|Trace)((?:\s+\w+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>(?:<\/\1>)?\s*$/;
const ATTR = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export const TAG_START = /^<(Cedar|Scenarios|Scenario|Trace)\b/;

function attrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR)) out[m[1]!] = m[2] ?? m[3] ?? "";
  return out;
}

/** One self-closing rule tag on its own line, or null when the line is not a known tag. */
export function parseTag(line: string): TagBlock | null {
  const m = TAG.exec(line.trim());
  if (!m) return null;
  const a = attrs(m[2] ?? "");
  switch (m[1]) {
    case "Cedar":
      return { kind: "cedar" };
    case "Scenarios":
      return { kind: "scenarios" };
    case "Scenario":
      return a.name ? { kind: "scenario", name: a.name } : null;
    default:
      return a.scenario ? { kind: "trace", scenario: a.scenario } : null;
  }
}

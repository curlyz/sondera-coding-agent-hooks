import type { Block } from "./mdx";

export type Section = { title: string; key: string; blocks: Block[] };

const KEYS: Record<string, string> = {
  "what it blocks": "bans",
  why: "why",
  "how it decides": "how",
  scenarios: "scenarios",
  "known gaps": "gaps",
};

/** Splits parsed MDX into its H2 sections; text before the first H2 gets an empty title. */
export function splitSections(blocks: Block[]): Section[] {
  const out: Section[] = [{ title: "", key: "intro", blocks: [] }];
  for (const b of blocks) {
    if (b.kind === "heading" && b.level === 2)
      out.push({ title: b.text, key: KEYS[b.text.trim().toLowerCase()] ?? b.text, blocks: [] });
    else out[out.length - 1]!.blocks.push(b);
  }
  return out.filter((s) => s.title || s.blocks.length);
}

/** True when a section only holds a TODO placeholder, so the page can say it is not written yet. */
export const isPlaceholder = (blocks: Block[]) =>
  blocks.length > 0 && blocks.every((b) => b.kind === "para" && /^TODO\b/.test(b.text));

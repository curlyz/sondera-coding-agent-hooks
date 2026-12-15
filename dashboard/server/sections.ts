export type Sections = {
  whatItBlocks: string | null;
  why: string | null;
  howItDecides: string | null;
  knownGaps: string | null;
  body: string;
};

type Key = "whatItBlocks" | "why" | "howItDecides" | "knownGaps";

const TITLES: Record<string, Key> = {
  "what it blocks": "whatItBlocks",
  why: "why",
  "how it decides": "howItDecides",
  "known gaps": "knownGaps",
};

function stripFrontmatter(mdx: string): string {
  const lines = mdx.split("\n");
  if (lines[0]?.trim() !== "---") return mdx.trim();
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  return (end < 0 ? mdx : lines.slice(end + 1).join("\n")).trim();
}

/** Splits an MDX page into its fixed second-level sections; the body without frontmatter is kept whole. */
export function splitSections(mdx: string | null): Sections {
  const out: Sections = {
    whatItBlocks: null,
    why: null,
    howItDecides: null,
    knownGaps: null,
    body: "",
  };
  if (!mdx) return out;
  out.body = stripFrontmatter(mdx);
  let key: Key | null = null;
  let buf: string[] = [];
  let fenced = false;
  const flush = () => {
    if (key) out[key] = buf.join("\n").trim() || null;
    buf = [];
  };
  for (const line of out.body.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    if (!fenced && line.startsWith("## ")) {
      flush();
      key = TITLES[line.slice(3).trim().toLowerCase()] ?? null;
    } else if (key) buf.push(line);
  }
  flush();
  return out;
}

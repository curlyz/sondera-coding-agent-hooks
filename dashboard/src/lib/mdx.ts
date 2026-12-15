import { parseFrontmatter } from "./frontmatter";
import { TAG_START, parseTag, type TagBlock } from "./tags";

export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "para"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "quote"; text: string }
  | { kind: "rule" }
  | TagBlock;

const TICKS = "`".repeat(3);
const LIST_ITEM = /^\s*([-*]|\d+\.)\s+/;
const HEADING = /^(#{1,4})\s+(.*)$/;
const RULE = /^---+\s*$/;

const startsBlock = (line: string) =>
  line.startsWith(TICKS) ||
  HEADING.test(line) ||
  line.startsWith(">") ||
  LIST_ITEM.test(line) ||
  TAG_START.test(line) ||
  RULE.test(line);

/** Parses the Markdown subset used by rule pages, plus the four rule tags. */
export function parseMdx(src: string): { meta: Record<string, string>; blocks: Block[] } {
  const { meta, body } = parseFrontmatter(src);
  const lines = body.split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const tag = parseTag(line);
    if (tag) {
      blocks.push(tag);
      i++;
    } else if (RULE.test(line)) {
      blocks.push({ kind: "rule" });
      i++;
    } else if (line.startsWith(TICKS)) {
      const lang = line.slice(3).trim();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith(TICKS)) buf.push(lines[i++]!);
      i++;
      blocks.push({ kind: "code", lang, text: buf.join("\n") });
    } else if (HEADING.test(line)) {
      const h = HEADING.exec(line)!;
      blocks.push({ kind: "heading", level: h[1]!.length, text: h[2]! });
      i++;
    } else if (line.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">"))
        buf.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: buf.join(" ") });
    } else if (LIST_ITEM.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && LIST_ITEM.test(lines[i]!))
        items.push(lines[i++]!.replace(LIST_ITEM, ""));
      blocks.push({ kind: "list", ordered, items });
    } else {
      const buf: string[] = [line];
      i++;
      while (i < lines.length && lines[i]!.trim() && !startsBlock(lines[i]!)) buf.push(lines[i++]!);
      blocks.push({ kind: "para", text: buf.join(" ") });
    }
  }
  return { meta, blocks };
}

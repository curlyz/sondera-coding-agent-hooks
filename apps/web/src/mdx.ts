export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "para"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "quote"; text: string }
  | { kind: "tag"; name: "Cedar" | "Scenarios" };

export function parseMdx(src: string): { meta: Record<string, string>; blocks: Block[] } {
  const meta: Record<string, string> = {};
  let body = src.replace(/\r\n/g, "\n");
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(body);
  if (fm) {
    body = body.slice(fm[0].length);
    for (const line of fm[1]!.split("\n")) {
      const m = /^([\w-]+):\s*(.*)$/.exec(line);
      if (m) meta[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
    }
  }
  const lines = body.split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const tag = /^<(Cedar|Scenarios)\s*\/?>(?:<\/\1>)?\s*$/.exec(line.trim());
    if (tag) { blocks.push({ kind: "tag", name: tag[1] as "Cedar" | "Scenarios" }); i++; continue; }
    const fence = /^```(\w*)/.exec(line);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) buf.push(lines[i++]!);
      i++;
      blocks.push({ kind: "code", lang: fence[1]!, text: buf.join("\n") });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { blocks.push({ kind: "heading", level: h[1]!.length, text: h[2]! }); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) buf.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: buf.join(" ") });
      continue;
    }
    const li = /^\s*([-*]|\d+\.)\s+/;
    if (li.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && li.test(lines[i]!)) items.push(lines[i++]!.replace(li, ""));
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(```|#{1,4}\s|>|\s*([-*]|\d+\.)\s|<(Cedar|Scenarios))/.test(lines[i]!)) {
      buf.push(lines[i++]!);
    }
    blocks.push({ kind: "para", text: buf.join(" ") });
  }
  return { meta, blocks };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inline(text: string): string {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" rel="noreferrer">$1</a>');
}

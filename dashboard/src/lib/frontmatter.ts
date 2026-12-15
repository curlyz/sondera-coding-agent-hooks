export function parseFrontmatter(src: string): { meta: Record<string, string>; body: string } {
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
  return { meta, body };
}

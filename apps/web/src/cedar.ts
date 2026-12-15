const KEYWORDS = new Set([
  "forbid", "permit", "when", "unless", "if", "then", "else", "in", "like", "has", "is", "true", "false",
]);
const BUILTIN = new Set(["principal", "action", "resource", "context"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const span = (cls: string, s: string) => `<span class="t-${cls}">${esc(s)}</span>`;

export function highlightCedar(src: string): string {
  const re =
    /(\/\/[^\n]*)|(@\w+)|("(?:[^"\\]|\\.)*")|(\b\d+\b)|([A-Za-z_]\w*(?:::[A-Za-z_]\w*)+(?=::"))|([A-Za-z_]\w*)|([\s\S])/g;
  let out = "";
  let prevDot = false;
  for (const m of src.matchAll(re)) {
    const [tok, comment, annot, str, num, ns, word] = m;
    if (comment) out += span("comment", tok);
    else if (annot) out += span("annot", tok);
    else if (str) out += span("string", tok);
    else if (num) out += span("number", tok);
    else if (ns) out += span("ns", tok);
    else if (word) {
      if (prevDot) out += span("prop", tok);
      else if (KEYWORDS.has(tok)) out += span("kw", tok);
      else if (BUILTIN.has(tok)) out += span("builtin", tok);
      else out += esc(tok);
    } else out += esc(tok);
    prevDot = tok === "." || (prevDot && /^\s+$/.test(tok));
  }
  return out;
}

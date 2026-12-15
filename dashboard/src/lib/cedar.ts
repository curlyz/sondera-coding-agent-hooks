const KEYWORDS = new Set([
  "forbid",
  "permit",
  "when",
  "unless",
  "if",
  "then",
  "else",
  "in",
  "like",
  "has",
  "is",
]);
const LITERALS = new Set(["true", "false"]);
const BUILTIN = new Set(["principal", "action", "resource", "context"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const span = (cls: string, s: string) => `<span class="t-${cls}">${esc(s)}</span>`;

/** A `like` pattern: wildcards stand out from literal text. */
function pattern(tok: string): string {
  return tok
    .split(/(\*|\\.)/)
    .map((part) =>
      part === "*" ? span("wild", part) : part.startsWith("\\") ? span("escape", part) : esc(part),
    )
    .join("");
}

const TOKEN =
  /(\/\/.*)|(@\w+)|("(?:[^"\\]|\\.)*")|(\b\d+\b)|([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*::(?="))|([A-Za-z_]\w*)|(==|!=|<=|>=|&&|\|\||[<>!+\-*.])|([\s\S])/g;

/** Highlights Cedar source into one HTML string per line. */
export function highlightCedar(src: string): string[] {
  return src.split("\n").map(highlightLine);
}

function highlightLine(line: string): string {
  let out = "";
  let prevWord = "";
  let afterDot = false;
  let entityNext = false;
  for (const m of line.matchAll(TOKEN)) {
    const [tok, comment, annot, str, num, ns, word, op] = m;
    if (comment) out += span("comment", tok);
    else if (annot) out += span("annot", tok);
    else if (str) {
      if (entityNext) out += span("entity", tok);
      else if (prevWord === "like") out += `<span class="t-string t-like">${pattern(str)}</span>`;
      else out += span("string", tok);
    } else if (num) out += span("number", tok);
    else if (ns) out += span("ns", tok);
    else if (word) {
      if (afterDot) out += span("prop", tok);
      else if (KEYWORDS.has(tok)) out += span("kw", tok);
      else if (LITERALS.has(tok)) out += span("number", tok);
      else if (BUILTIN.has(tok)) out += span("builtin", tok);
      else out += esc(tok);
    } else if (op) out += span("op", tok);
    else out += esc(tok);
    entityNext = !!ns;
    if (tok.trim()) {
      afterDot = tok === ".";
      prevWord = word ?? (str ? prevWord : "");
      if (str || op) prevWord = word ?? "";
    }
  }
  return out;
}

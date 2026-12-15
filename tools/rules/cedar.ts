// Minimal Cedar policy reader: enough to extract annotations, actions and the
// `like` patterns of a `when` clause. It does not evaluate Cedar.

export type Part = { star: true } | { star: false; text: string };
export type Field = "command" | "path" | "prompt" | "host";
export type Constraint = Partial<Record<Field, Part[][]>>;

export type Parsed = {
  annotations: Record<string, string>;
  effect: "forbid" | "permit" | null;
  policyCount: number;
  actions: string[];
  clauses: string[];
  idLine: number;
};

/** Replace comments and string contents by spaces so structural scans are safe. */
export function blank(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") out += (i++, " ");
    } else if (c === '"') {
      out += '"';
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\") {
          out += " ";
          i++;
        }
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      out += '"';
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function matchClose(b: string, open: number): number {
  const o = b[open];
  const cl = o === "(" ? ")" : o === "{" ? "}" : "]";
  let depth = 0;
  for (let i = open; i < b.length; i++) {
    if (b[i] === o) depth++;
    else if (b[i] === cl && --depth === 0) return i;
  }
  return -1;
}

export function parseCedar(src: string): Parsed {
  const b = blank(src);
  const annotations: Record<string, string> = {};
  for (const m of src.matchAll(/@(\w+)\("((?:[^"\\]|\\.)*)"\)/g)) {
    if (b[m.index!] === "@") annotations[m[1]] = m[2].replace(/\\(.)/g, "$1");
  }
  const idm = /@id\(/.exec(b);
  const idLine = idm ? src.slice(0, idm.index).split("\n").length : 1;
  const heads = [...b.matchAll(/(^|\s)(forbid|permit)\s*\(/g)];
  const effect = heads.length ? (heads[0][2] as "forbid" | "permit") : null;
  const actions: string[] = [];
  const clauses: string[] = [];
  if (heads.length) {
    const open = heads[0].index! + heads[0][0].length - 1;
    const close = matchClose(b, open);
    const head = src.slice(open, close + 1);
    for (const m of head.matchAll(/Sondera::Action::"(\w+)"/g)) actions.push(m[1]);
    let pos = close + 1;
    const re = /(when|unless)\s*\{/g;
    re.lastIndex = pos;
    for (let m = re.exec(b); m; m = re.exec(b)) {
      const bo = m.index + m[0].length - 1;
      const bc = matchClose(b, bo);
      if (bc < 0) break;
      const body = src.slice(bo + 1, bc);
      clauses.push(m[1] === "unless" ? `__unless__${body}` : body);
      re.lastIndex = bc + 1;
    }
  }
  return { annotations, effect, policyCount: heads.length, actions, clauses, idLine };
}

// ---- like patterns ---------------------------------------------------------

export function parsePattern(raw: string): Part[] {
  const parts: Part[] = [];
  let text = "";
  const flush = () => {
    if (text) parts.push({ star: false, text });
    text = "";
  };
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === "\\") {
      const n = raw[++i];
      if (n === "*") text += "*";
      else if (n === "n") text += "\n";
      else if (n === "t") text += "\t";
      else text += n ?? "";
    } else if (c === "*") {
      flush();
      parts.push({ star: true });
    } else text += c;
  }
  flush();
  return parts;
}

export function globMatch(parts: Part[], s: string): boolean {
  const re = parts
    .map((p) => (p.star ? "[\\s\\S]*" : p.text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")))
    .join("");
  return new RegExp(`^${re}$`).test(s);
}

export function patternText(parts: Part[]): string {
  return parts.map((p) => (p.star ? "*" : p.text)).join("");
}

export function witness(parts: Part[], field: Field): string {
  let out = "";
  parts.forEach((p, i) => {
    if (!p.star) {
      out += p.text;
      return;
    }
    const prev = out;
    const next = parts[i + 1] && !parts[i + 1].star ? (parts[i + 1] as { text: string }).text : "";
    const last = i === parts.length - 1;
    if (i === 0) {
      if (field === "path") out += next.startsWith("/") ? "/tmp/demo" : "/tmp/demo/";
      else if (field === "host") out += "sub";
    } else if (prev.endsWith(" ")) {
      out += field === "command" ? "/tmp/demo/target" : "target";
    } else if (prev.endsWith("/")) out += "file";
    else if (!last) out += "x";
  });
  return out;
}

// ---- expression tree -------------------------------------------------------

type Node =
  | { k: "or" | "and"; kids: Node[] }
  | { k: "not"; kid: Node }
  | { k: "like"; field: Field; parts: Part[] }
  | { k: "neutral" }
  | { k: "opaque"; text: string };

class ExprParser {
  i = 0;
  constructor(private s: string) {}
  ws() {
    for (;;) {
      while (/\s/.test(this.s[this.i] ?? "")) this.i++;
      if (this.s.startsWith("//", this.i)) while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++;
      else break;
    }
  }
  or(): Node {
    const kids = [this.and()];
    for (this.ws(); this.s.startsWith("||", this.i); this.ws()) {
      this.i += 2;
      kids.push(this.and());
    }
    return kids.length === 1 ? kids[0] : { k: "or", kids };
  }
  and(): Node {
    const kids = [this.unary()];
    for (this.ws(); this.s.startsWith("&&", this.i); this.ws()) {
      this.i += 2;
      kids.push(this.unary());
    }
    return kids.length === 1 ? kids[0] : { k: "and", kids };
  }
  unary(): Node {
    this.ws();
    if (this.s[this.i] === "!" && this.s[this.i + 1] !== "=") {
      this.i++;
      return { k: "not", kid: this.unary() };
    }
    if (this.s[this.i] === "(") {
      this.i++;
      const n = this.or();
      this.ws();
      if (this.s[this.i] === ")") this.i++;
      return n;
    }
    return this.atom();
  }
  atom(): Node {
    const start = this.i;
    let depth = 0;
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === '"') {
        this.i++;
        while (this.i < this.s.length && this.s[this.i] !== '"') this.i += this.s[this.i] === "\\" ? 2 : 1;
        this.i++;
        continue;
      }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") {
        if (depth === 0) break;
        depth--;
      } else if (depth === 0 && (this.s.startsWith("&&", this.i) || this.s.startsWith("||", this.i))) break;
      this.i++;
    }
    return classify(this.s.slice(start, this.i).trim());
  }
}

const STR = '"((?:[^"\\\\]|\\\\.)*)"';
function classify(t: string): Node {
  let m = new RegExp(`^context\\.(command|path_normalized|prompt)\\s+like\\s+${STR}$`).exec(t);
  if (m) return { k: "like", field: m[1] === "path_normalized" ? "path" : (m[1] as Field), parts: parsePattern(m[2]) };
  m = new RegExp(`^context\\.url_parse\\.host\\s+like\\s+${STR}$`).exec(t);
  if (m) return { k: "like", field: "host", parts: parsePattern(m[1]) };
  m = new RegExp(`^context\\.url_parse\\.host\\s*==\\s*${STR}$`).exec(t);
  if (m) return { k: "like", field: "host", parts: [{ star: false, text: m[1] }] };
  if (/^context has \w+$/.test(t) || /^context\.(parse|url_parse)\.ok$/.test(t)) return { k: "neutral" };
  return { k: "opaque", text: t };
}

/** Sets of pattern constraints, each satisfiable by one event. Empty list means not derivable. */
function sets(n: Node): Constraint[] {
  switch (n.k) {
    case "like":
      return [{ [n.field]: [n.parts] }];
    case "neutral":
      return [{}];
    case "opaque":
      return [];
    case "not":
      return n.kid.k === "neutral" ? [{}] : [];
    case "or":
      return n.kids.flatMap(sets);
    case "and": {
      let acc: Constraint = {};
      for (const kid of n.kids) {
        const s = sets(kid)[0];
        if (!s) return [];
        for (const f of Object.keys(s) as Field[]) acc[f] = [...(acc[f] ?? []), ...s[f]!];
      }
      return [acc];
    }
  }
}

function hasOpaque(n: Node): boolean {
  if (n.k === "opaque") return true;
  if (n.k === "not") return n.kid.k !== "neutral";
  if (n.k === "or" || n.k === "and") return n.kids.some(hasOpaque);
  return false;
}

function resolve(c: Constraint): Partial<Record<Field, string>> | null {
  const out: Partial<Record<Field, string>> = {};
  for (const f of Object.keys(c) as Field[]) {
    const pats = c[f]!;
    const base = pats.map((p) => witness(p, f));
    const cands = [...base];
    if (f === "command" || f === "prompt") for (const a of base) for (const b of base) if (a !== b) cands.push(`${a} ${b}`);
    const hit = cands.find((s) => pats.every((p) => globMatch(p, s)));
    if (hit === undefined) return null;
    out[f] = hit;
  }
  return out;
}

export type Derivation = {
  groups: { pattern: string; values: Partial<Record<Field, string>> }[];
  /** Every like pattern in the policy, by field, used to verify near-misses. */
  allPatterns: Partial<Record<Field, Part[][]>>;
  opaque: boolean;
  unless: boolean;
};

export function derive(clauses: string[]): Derivation {
  const groups: Derivation["groups"] = [];
  const allPatterns: Derivation["allPatterns"] = {};
  let opaque = false;
  let unless = false;
  const collect = (n: Node) => {
    if (n.k === "like") (allPatterns[n.field] ??= []).push(n.parts);
    else if (n.k === "or" || n.k === "and") n.kids.forEach(collect);
    else if (n.k === "not") collect(n.kid);
  };
  for (const raw of clauses) {
    const isUnless = raw.startsWith("__unless__");
    const body = isUnless ? raw.slice(10) : raw;
    const tree = new ExprParser(body).or();
    collect(tree);
    if (isUnless) {
      unless = true;
      continue;
    }
    if (hasOpaque(tree)) opaque = true;
    for (const c of sets(tree)) {
      const values = resolve(c);
      if (!values || !Object.keys(values).length) continue;
      const pattern = (Object.keys(c) as Field[]).map((f) => c[f]!.map(patternText).join(" + ")).join(" + ");
      if (!groups.some((g) => JSON.stringify(g.values) === JSON.stringify(values))) groups.push({ pattern, values });
    }
  }
  return { groups, allPatterns, opaque, unless };
}

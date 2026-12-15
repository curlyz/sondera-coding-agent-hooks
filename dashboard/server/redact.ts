const SHAPES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /(:\/\/[^\s/:@]+:)[^\s/@]+(@)/g,
];
const ASSIGNMENT =
  /\b((?:[A-Za-z0-9_]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[A-Za-z0-9_]*))(\s*[=:]\s*)(["']?)[^\s"']{6,}\3/gi;

const MARK = "[redacted]";

/** Masks obvious secret shapes; never a guarantee, a second line of defence for text shown in the dashboard. */
export function redact(text: string): string {
  let out = text;
  for (const re of SHAPES) out = out.replace(re, (m, a, b) => (b === "@" ? `${a}${MARK}@` : MARK));
  return out.replace(ASSIGNMENT, (_m, k, sep) => `${k}${sep}${MARK}`);
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Redacts and clips every string in a JSON-like value. */
export function redactDeep(v: unknown, max = 2000): unknown {
  if (typeof v === "string") return truncate(redact(v), max);
  if (Array.isArray(v)) return v.map((x) => redactDeep(x, max));
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactDeep(x, max)]));
  return v;
}

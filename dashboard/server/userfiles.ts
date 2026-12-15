import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, basename, join } from "node:path";

const KEEP_BACKUPS = 10;

/** One writer at a time, so two mutations never interleave a read-modify-write. */
let chain: Promise<unknown> = Promise.resolve();
export function serialized<T>(fn: () => T | Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

/** Writes beside the target, then renames; the previous file is copied to a timestamped backup first. */
export function atomicWrite(path: string, text: string): { backup: string | null } {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let backup: string | null = null;
  if (existsSync(path)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backup = `${path}.bak-${stamp}`;
    copyFileSync(path, backup);
    pruneBackups(path);
  }
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, path);
  return { backup };
}

function pruneBackups(path: string): void {
  const dir = dirname(path);
  const prefix = `${basename(path)}.bak-`;
  const old = readdirSync(dir)
    .filter((n) => n.startsWith(prefix))
    .sort();
  for (const n of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS)))
    rmSync(join(dir, n), { force: true });
}

export function restoreBackup(path: string, backup: string | null): void {
  if (backup && existsSync(backup)) copyFileSync(backup, path);
  else rmSync(path, { force: true });
}

export type TomlTable = { [key: string]: TomlValue };
export type TomlValue = string | number | boolean | TomlValue[] | TomlTable;

export function readToml(path: string): TomlTable {
  if (!existsSync(path)) return {};
  return Bun.TOML.parse(readFileSync(path, "utf8")) as TomlTable;
}

const isTable = (v: TomlValue): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const quote = (s: string) => JSON.stringify(s);

function scalar(v: TomlValue): string {
  if (typeof v === "string") return quote(v);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(scalar).join(", ")}]`;
  throw new Error("nested table inside an array is not supported");
}

function emit(table: TomlTable, path: string[], out: string[]): void {
  const keys = Object.keys(table);
  const plain = keys.filter((k) => !isTable(table[k]!));
  const nested = keys.filter((k) => isTable(table[k]!));
  if (plain.length && path.length) out.push(`[${path.map(quote).join(".")}]`);
  for (const k of plain) out.push(`${quote(k)} = ${scalar(table[k]!)}`);
  if (plain.length) out.push("");
  for (const k of nested) emit(table[k] as TomlTable, [...path, k], out);
}

export function stringifyToml(table: TomlTable): string {
  const out: string[] = [];
  const top = Object.fromEntries(Object.entries(table).filter(([, v]) => !isTable(v)));
  emit(top, [], out);
  for (const [k, v] of Object.entries(table)) if (isTable(v)) emit(v, [k], out);
  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

function canonical(v: TomlValue): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (isTable(v))
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k]!)}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/** Writes a TOML table atomically, re-reads it to prove it parses back to the same data, and rolls back otherwise. */
export function writeTomlChecked(path: string, table: TomlTable): void {
  const text = stringifyToml(table);
  const { backup } = atomicWrite(path, text);
  try {
    const back = readToml(path);
    if (canonical(back) !== canonical(table))
      throw new Error("re-read does not match what was written");
  } catch (e) {
    restoreBackup(path, backup);
    throw new Error(`refused to keep ${path}: ${(e as Error).message}`);
  }
}

export function readJsonFile<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonChecked(path: string, value: unknown): void {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  const { backup } = atomicWrite(path, text);
  try {
    JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    restoreBackup(path, backup);
    throw new Error(`refused to keep ${path}: ${(e as Error).message}`);
  }
}

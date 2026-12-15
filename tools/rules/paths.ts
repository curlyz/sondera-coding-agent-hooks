import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";

export const REPO = resolve(import.meta.dir, "../..");
export const POLICIES_DIR = join(REPO, ".sondera/policies");
export const CEDAR_DIR = join(POLICIES_DIR, "cedar");
export const SUITE_DIR = join(POLICIES_DIR, "tests");
export const BASELINE_FILE = join(import.meta.dir, "baseline.json");

export function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

export const countCedar = () => walk(CEDAR_DIR).filter((p) => p.endsWith(".cedar")).length;

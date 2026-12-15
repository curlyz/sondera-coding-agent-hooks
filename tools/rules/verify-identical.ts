// Confirms every migrated <id>/<id>.cedar is byte-identical to the policy at
// `<rev>:.sondera/policies/cedar/<id>.cedar`. Usage: bun run verify-identical.ts [rev=main]
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CEDAR_DIR, REPO } from "./paths.ts";

const rev = process.argv[2] ?? "main";
let same = 0;
const bad: string[] = [];
for (const e of readdirSync(CEDAR_DIR, { withFileTypes: true }).filter((x) => x.isDirectory())) {
  const now = readFileSync(join(CEDAR_DIR, e.name, `${e.name}.cedar`));
  const p = Bun.spawnSync(["jj", "file", "show", "-r", rev, `.sondera/policies/cedar/${e.name}.cedar`], { cwd: REPO });
  if (p.exitCode !== 0 || !Buffer.from(p.stdout).equals(now)) bad.push(e.name);
  else same++;
}
console.log(`byte-identical: ${same}, different or missing: ${bad.length}`);
for (const b of bad) console.log(`  ${b}`);
process.exit(bad.length ? 1 : 0);

import { check } from "./check.ts";
import { migrate } from "./migrate.ts";

const cmd = process.argv[2];
if (cmd === "migrate") migrate();
else if (cmd === "check") process.exit(check());
else {
  console.error("usage: bun run tools/rules/cli.ts <migrate|check>");
  process.exit(2);
}

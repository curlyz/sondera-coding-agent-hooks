import { homedir } from "node:os";
import { join } from "node:path";

/** The Sondera home: trajectories, user-level config and flags. Same default as server.ts. */
export const HOME = process.env.SONDERA_HOME ?? join(homedir(), ".sondera");

/** `~/.sondera/projects.toml` style label for a path under the home. */
export const tilde = (p: string): string => {
  const h = homedir();
  return p.startsWith(h) ? `~${p.slice(h.length)}` : p;
};

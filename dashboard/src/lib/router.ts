export type Route =
  | { page: "rules" }
  | { page: "rule"; id: string }
  | { page: "coverage" }
  | { page: "runs" }
  | { page: "run"; id: string }
  | { page: "project"; path: string }
  | { page: "play"; ruleId: string; index: number };

/** Parses `#/section/a/b` into a route; unknown paths land on the rules index. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?")[0]!;
  const [, section, a, b] = path.split("/").map((s) => decodeURIComponent(s));
  switch (section) {
    case "rules":
      return a ? { page: "rule", id: a } : { page: "rules" };
    case "coverage":
      return { page: "coverage" };
    case "runs":
      return a ? { page: "run", id: a } : { page: "runs" };
    case "projects":
      return a ? { page: "project", path: a } : { page: "rules" };
    case "play":
      return { page: "play", ruleId: a ?? "", index: b === undefined ? -1 : Number(b) };
    default:
      return { page: "rules" };
  }
}

export const projectHref = (path: string) => `#/projects/${encodeURIComponent(path)}`;
export const ruleHref = (id: string) => `#/rules/${encodeURIComponent(id)}`;

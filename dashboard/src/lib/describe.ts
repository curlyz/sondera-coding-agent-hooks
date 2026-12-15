import type { Scenario, ScenarioEvent } from "../types";

export type ExampleKind = "blocked" | "allowed" | "gap";

/** The part of the event a person reads: the command, the path or the URL. */
export function eventDetail(e: ScenarioEvent): string {
  const i = e.input ?? {};
  return String(
    i.command ?? i.file_path ?? i.path ?? i.url ?? i.prompt ?? i.pattern ?? JSON.stringify(i),
  );
}

/** The event as a plain sentence start: "runs the shell command", "writes the file". */
export function eventVerb(e: ScenarioEvent): string {
  switch (e.tool) {
    case "Bash":
      return "runs the shell command";
    case "Read":
      return "reads the file";
    case "Write":
    case "Edit":
    case "MultiEdit":
      return "writes the file";
    case "WebFetch":
      return "fetches the address";
    default:
      return `uses ${e.tool} with`;
  }
}

/** Blocked cases first, near misses next, known limits (allow-gap files or "known gap" names) last. */
export function exampleKind(file: string, s: Scenario | null): ExampleKind {
  const decision = s?.expect?.decision ?? s?.steps?.[0]?.expect?.decision;
  if (file.startsWith("allow-gap") || /known gap/i.test(s?.name ?? "")) return "gap";
  return decision === "Allow" ? "allowed" : "blocked";
}

export const KIND_ORDER: ExampleKind[] = ["blocked", "allowed", "gap"];

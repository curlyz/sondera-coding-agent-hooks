import { join } from "node:path";
import { GraphQLError } from "graphql";
import { HOME } from "./env";
import { allIncidents, trajectoryOf, type EventRec, type IncidentBase } from "./events";
import { readJsonFile, serialized, writeJsonChecked } from "./userfiles";
import { redact, truncate } from "./redact";
import { effectiveMode } from "./rulestate";

export type Outcome = "RETRIED_DIFFERENTLY" | "ASKED_USER" | "STOPPED" | "CONTINUED" | "UNKNOWN";
type ActionKind =
  | "shell"
  | "file-read"
  | "file-write"
  | "file-delete"
  | "web-fetch"
  | "prompt"
  | "result";

const FLAGS = join(HOME, "incident-flags.json");
const WINDOW = 12;
const EXCERPT = 400;

type Flags = { falsePositives: Record<string, string> };
const flags = (): Flags => {
  const f = readJsonFile<Partial<Flags>>(FLAGS, {});
  return { falsePositives: f.falsePositives ?? {} };
};

export function actionKind(r: EventRec | null): ActionKind {
  if (!r) return "result";
  switch (r.type) {
    case "ShellCommand":
      return "shell";
    case "WebFetch":
      return "web-fetch";
    case "Prompt":
      return "prompt";
    case "FileOperation": {
      const op = String(r.data.operation ?? "").toLowerCase();
      if (op === "read") return "file-read";
      if (op === "delete" || op === "remove") return "file-delete";
      return "file-write";
    }
    default:
      return r.type === "ToolCall" ? "shell" : "result";
  }
}

function keyOf(r: EventRec): string {
  const d = r.data;
  if (d.command) return String(d.command);
  if (d.url) return String(d.url);
  if (d.path) return `${d.operation ?? ""} ${d.path}`;
  return String(d.content ?? "");
}

/** What the agent did next, judged from the following events of the same trajectory. */
export function outcomeOf(inc: IncidentBase): Outcome {
  const list = trajectoryOf(inc.runId);
  const a = inc.action;
  const kind = actionKind(a);
  const key = a ? keyOf(a) : "";
  let looked = 0;
  for (let j = inc.adjIdx + 1; j < list.length && looked < WINDOW; j++) {
    const e = list[j]!;
    if (e.type === "Adjudicated") continue;
    looked++;
    if (e.type === "Completed") return "STOPPED";
    if (e.type === "Prompt" && String(e.data.role) === "User" && e.id !== a?.id)
      return "ASKED_USER";
    if (actionKind(e) !== kind || e.category !== "Action") continue;
    if (keyOf(e) !== key) return "RETRIED_DIFFERENTLY";
    if (e.decision && e.decision.decision !== "Deny") return "CONTINUED";
  }
  return looked === 0 ? "STOPPED" : "UNKNOWN";
}

export function conversationOf(inc: IncidentBase): { role: string; text: string; at: string }[] {
  const list = trajectoryOf(inc.runId);
  const from = (inc.action?.idx ?? inc.adjIdx) - 1;
  let user: EventRec | null = null;
  let assistant: EventRec | null = null;
  for (let j = Math.min(from, list.length - 1); j >= 0 && !(user && assistant); j--) {
    const e = list[j]!;
    if (e.type === "Adjudicated") continue;
    if (
      !assistant &&
      (e.type === "Thought" || (e.type === "Prompt" && String(e.data.role) === "Assistant"))
    )
      assistant = e;
    if (!user && e.type === "Prompt" && String(e.data.role) === "User") user = e;
    if (user && assistant === null && j < from - 200) break;
  }
  const text = (e: EventRec) =>
    truncate(redact(String(e.data.content ?? e.data.thought ?? "")), EXCERPT);
  return [
    user && { role: "user", text: text(user), at: user.timestamp },
    assistant && { role: "assistant", text: text(assistant), at: assistant.timestamp },
  ]
    .filter((x): x is { role: string; text: string; at: string } => !!x)
    .sort((x, y) => x.at.localeCompare(y.at));
}

function reasonOf(inc: IncidentBase, enforced: boolean): string {
  const lines = inc.decision.policies
    .filter((p) => p.id !== "default-permit")
    .map((p) => (p.description ? `${p.id}: ${p.description}` : p.id));
  const deny = inc.decision.decision === "Deny";
  const head = enforced
    ? deny
      ? "Blocked."
      : "Needs approval."
    : `Not enforced for this project: this ${deny ? "would have been blocked" : "would have needed approval"}.`;
  return redact([head, ...lines].join("\n"));
}

/** Enforced unless the rule is set to MONITOR or OFF for the incident's project; the recorded engine mode is only the policy set's label. */
function enforcement(inc: IncidentBase): { enforced: boolean; mode: string } {
  const project = inc.action?.projectPath ?? inc.decision.projectPath;
  const m = effectiveMode(inc.ruleId, project);
  return m === "ACTIVE"
    ? { enforced: true, mode: "Enforce" }
    : { enforced: false, mode: m === "MONITOR" ? "Monitor" : "Off" };
}

export type IncidentView = ReturnType<typeof view>;

export function view(inc: IncidentBase, flagged = flags().falsePositives) {
  const a = inc.action;
  const { enforced, mode } = enforcement(inc);
  return {
    enforced,
    id: inc.id,
    at: inc.at,
    ruleId: inc.ruleId,
    ruleIds: inc.ruleIds,
    decision: inc.decision,
    mode,
    projectPath: a?.projectPath ?? inc.decision.projectPath,
    cwd: a?.cwd ?? null,
    agent: inc.agent ?? "unknown",
    sessionId: a?.sessionId ?? inc.runId,
    runId: inc.runId,
    actionKind: actionKind(a),
    action: a?.data ?? {},
    reason: reasonOf(inc, enforced),
    conversation: conversationOf(inc),
    outcome: outcomeOf(inc),
    falsePositive: inc.id in flagged,
  };
}

export type IncidentFilter = {
  ruleId?: string | null;
  project?: string | null;
  since?: string | null;
  outcome?: Outcome | null;
};

function select(f: IncidentFilter): IncidentBase[] {
  const since = f.since ? new Date(f.since).toISOString() : null;
  return allIncidents().filter(
    (i) =>
      (!f.ruleId || i.ruleId === f.ruleId) &&
      (!f.project || (i.action?.projectPath ?? i.decision.projectPath) === f.project) &&
      (!since || i.at >= since) &&
      (!f.outcome || outcomeOf(i) === f.outcome),
  );
}

export function queryIncidents(
  f: IncidentFilter & { first?: number | null; after?: string | null },
) {
  if (f.since && Number.isNaN(Date.parse(f.since)))
    throw new GraphQLError("since must be an ISO 8601 time", {
      extensions: { code: "bad-request" },
    });
  const first = Math.min(Math.max(f.first ?? 50, 1), 200);
  const after = f.after ? Number(f.after) : Infinity;
  const matching = select(f).filter((i) => i.seq < after);
  matching.sort((a, b) => b.seq - a.seq);
  const page = matching.slice(0, first);
  const flagged = flags().falsePositives;
  return {
    edges: page.map((i) => ({ cursor: String(i.seq), node: view(i, flagged) })),
    pageInfo: {
      hasNextPage: matching.length > page.length,
      endCursor: page.length ? String(page.at(-1)!.seq) : null,
    },
    totalCount: select(f).length,
  };
}

export const getIncident = (id: string) => {
  const inc = allIncidents().find((i) => i.id === id);
  return inc ? view(inc) : null;
};

export function incidentStats(f: { ruleId?: string | null; project?: string | null }) {
  const list = select(f);
  const perDay = new Map<string, number>();
  const byProject = new Map<string, number>();
  let lastAt: string | null = null;
  for (const i of list) {
    const day = i.at.slice(0, 10);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
    const p = i.action?.projectPath ?? i.decision.projectPath ?? "(unknown)";
    byProject.set(p, (byProject.get(p) ?? 0) + 1);
    if (!lastAt || i.at > lastAt) lastAt = i.at;
  }
  const days: { day: string; count: number }[] = [];
  const keys = [...perDay.keys()].sort();
  if (keys.length) {
    const end = new Date(`${keys.at(-1)}T00:00:00Z`);
    const start = new Date(
      Math.max(Date.parse(`${keys[0]}T00:00:00Z`), end.getTime() - 89 * 86_400_000),
    );
    for (let d = start; d <= end; d = new Date(d.getTime() + 86_400_000)) {
      const day = d.toISOString().slice(0, 10);
      days.push({ day, count: perDay.get(day) ?? 0 });
    }
  }
  return {
    total: list.length,
    denies: list.filter((i) => i.decision.decision === "Deny").length,
    escalations: list.filter((i) => i.decision.decision === "Escalate").length,
    monitorWouldDeny: list.filter((i) => i.decision.decision === "Deny" && !enforcement(i).enforced)
      .length,
    perDay: days,
    byProject: [...byProject].sort((a, b) => b[1] - a[1]).map(([path, count]) => ({ path, count })),
    lastAt,
  };
}

export function markFalsePositive(id: string, value: boolean) {
  return serialized(() => {
    if (!getIncident(id))
      throw new GraphQLError("incident not found", { extensions: { code: "not-found" } });
    const f = flags();
    if (value) f.falsePositives[id] = new Date().toISOString();
    else delete f.falsePositives[id];
    writeJsonChecked(FLAGS, f);
    return getIncident(id)!;
  });
}

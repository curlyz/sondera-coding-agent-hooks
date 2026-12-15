import { closeSync, existsSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { HOME } from "./env";
import { resolveProject } from "./projects";
import { redactDeep } from "./redact";

type Wire = {
  event_id: string;
  trajectory_id?: string;
  agent?: { id: string; provider: string; platform: string };
  timestamp: string;
  event: { category: string; payload: { type: string; data: Record<string, unknown> } };
  causality?: { causation_id: string | null };
};

export type PolicyRef = { id: string; description: string };

export type DecisionRec = {
  decision: "Allow" | "Deny" | "Escalate";
  mode: string;
  policies: PolicyRef[];
  eventId: string;
  adjudicationId: string;
  timestamp: string;
  runId: string;
  projectPath: string | null;
};

export type EventRec = {
  seq: number;
  id: string;
  runId: string;
  sessionId: string;
  timestamp: string;
  category: string;
  type: string;
  data: Record<string, unknown>;
  agent: string | null;
  projectPath: string | null;
  cwd: string | null;
  decision: DecisionRec | null;
  ruleIds: string[];
  /** position in its trajectory's event list */
  idx: number;
};

export type IncidentBase = {
  seq: number;
  id: string;
  at: string;
  ruleId: string;
  ruleIds: string[];
  decision: DecisionRec;
  action: EventRec | null;
  adjIdx: number;
  runId: string;
  agent: string | null;
};

export type Notice = { kind: "event" | "decision"; rec: EventRec };

const MAX_DATA_STRING = 4000;
const FLUSH_MS = 1500;
const THROTTLE_MS = 300;
const MAX_READ = 64 * 1024 * 1024;
/** Event types the engine never adjudicates: they are announced at once. */
const UNJUDGED = /(Output|Result|Thought|Started|Completed)$/;

const files = new Map<string, { offset: number; tail: string }>();
const trajectories = new Map<string, EventRec[]>();
const byId = new Map<string, EventRec>();
const seenAdjudications = new Set<string>();
const lastCwd = new Map<string, string>();
const dirProject = new Map<string, string>();
const emitted = new Set<string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<(n: Notice) => void>();
const all: EventRec[] = [];
const incidents: IncidentBase[] = [];
let seq = 0;
let incidentSeq = 0;
let version = 0;
let lastRefresh = 0;
let poller: ReturnType<typeof setInterval> | null = null;

const hasher = (s: string) => new Bun.CryptoHasher("sha256").update(s).digest("hex").slice(0, 20);

function clipStrings(data: Record<string, unknown>): Record<string, unknown> {
  return redactDeep(data, MAX_DATA_STRING) as Record<string, unknown>;
}

function projectOfDir(dir: string): string {
  const hit = dirProject.get(dir);
  if (hit) return hit;
  const p = resolveProject(dir);
  dirProject.set(dir, p);
  return p;
}

function emit(n: Notice): void {
  for (const l of listeners) l(n);
}

function announce(rec: EventRec): void {
  if (emitted.has(rec.id)) return;
  emitted.add(rec.id);
  emit({ kind: "event", rec });
}

function flushLater(rec: EventRec): void {
  timers.set(
    rec.id,
    setTimeout(() => {
      timers.delete(rec.id);
      announce(rec);
    }, FLUSH_MS),
  );
}

function ingest(w: Wire, runId: string): void {
  const p = w.event.payload;
  const target = p.type === "Adjudicated" ? w.causality?.causation_id : null;
  if (p.type === "Adjudicated") {
    if (seenAdjudications.has(w.event_id)) return;
    seenAdjudications.add(w.event_id);
  } else if (byId.has(w.event_id)) return;

  const list = trajectories.get(runId) ?? [];
  trajectories.set(runId, list);
  const action = target ? byId.get(target) : undefined;

  if (p.type === "Adjudicated") {
    const meta =
      (p.data.metadata as { policy_id: string; description: string }[] | undefined) ?? [];
    const policies = meta.map((m) => ({ id: m.policy_id, description: m.description ?? "" }));
    const decision: DecisionRec = {
      decision: p.data.decision as DecisionRec["decision"],
      mode: String(p.data.mode ?? ""),
      policies,
      eventId: target ?? w.event_id,
      adjudicationId: w.event_id,
      timestamp: w.timestamp,
      runId,
      projectPath: action?.projectPath ?? null,
    };
    let carrier = action;
    if (!carrier) {
      carrier = newRec(w, runId, list);
      carrier.decision = decision;
      carrier.ruleIds = policies.map((x) => x.id);
    } else {
      carrier.decision = decision;
      carrier.ruleIds = policies.map((x) => x.id);
      const t = timers.get(carrier.id);
      if (t) {
        clearTimeout(t);
        timers.delete(carrier.id);
      }
    }
    list.push({
      ...carrier,
      idx: list.length,
      id: w.event_id,
      type: "Adjudicated",
      category: w.event.category,
      data: {},
    });
    const adjIdx = list.length - 1;
    if (decision.decision !== "Allow") {
      const ids = policies.map((x) => x.id).filter((id) => id !== "default-permit");
      for (const ruleId of ids) {
        incidents.push({
          seq: ++incidentSeq,
          id: hasher(`${runId}|${w.event_id}|${ruleId}`),
          at: w.timestamp,
          ruleId,
          ruleIds: ids,
          decision,
          action: action ?? null,
          adjIdx,
          runId,
          agent: carrier.agent,
        });
      }
    }
    emit({ kind: "decision", rec: carrier });
    announce(carrier);
    version++;
    return;
  }

  const rec = newRec(w, runId, list);
  list.push(rec);
  if (!UNJUDGED.test(p.type)) flushLater(rec);
  else announce(rec);
  version++;
}

function newRec(w: Wire, runId: string, list: EventRec[]): EventRec {
  const p = w.event.payload;
  const data = clipStrings(p.data);
  const wd =
    typeof p.data.working_dir === "string"
      ? p.data.working_dir
      : typeof p.data.cwd === "string"
        ? p.data.cwd
        : null;
  if (wd) lastCwd.set(runId, wd);
  const dir =
    wd ?? lastCwd.get(runId) ?? (typeof p.data.path === "string" ? dirname(p.data.path) : null);
  const rec: EventRec = {
    seq: ++seq,
    id: w.event_id,
    runId,
    sessionId: w.trajectory_id ?? runId,
    timestamp: w.timestamp,
    category: w.event.category,
    type: p.type,
    data,
    agent: w.agent?.id ?? null,
    projectPath: dir ? projectOfDir(dir) : null,
    cwd: dir,
    decision: null,
    ruleIds: [],
    idx: list.length,
  };
  all.push(rec);
  byId.set(rec.id, rec);
  return rec;
}

function readNew(path: string, st: { offset: number; tail: string }): string[] {
  const size = statSync(path).size;
  if (size < st.offset) {
    st.offset = 0;
    st.tail = "";
  }
  if (size === st.offset) return [];
  const len = Math.min(size - st.offset, MAX_READ);
  const buf = Buffer.alloc(len);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, len, st.offset);
  } finally {
    closeSync(fd);
  }
  st.offset += len;
  const text = st.tail + buf.toString("utf8");
  const lines = text.split("\n");
  st.tail = lines.pop() ?? "";
  return lines.filter((l) => l.trim());
}

/** Reads every new trajectory line (new files too) and ingests it in timestamp order. Cheap when nothing changed. */
export function refresh(force = false): void {
  const now = Date.now();
  if (!force && now - lastRefresh < THROTTLE_MS) return;
  lastRefresh = now;
  const dir = join(HOME, "trajectories");
  if (!existsSync(dir)) return;
  const batch: { w: Wire; runId: string }[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".jsonl")) continue;
    const path = join(dir, name);
    const st = files.get(path) ?? { offset: 0, tail: "" };
    files.set(path, st);
    let lines: string[];
    try {
      lines = readNew(path, st);
    } catch {
      continue;
    }
    for (const line of lines) {
      try {
        const w = JSON.parse(line) as Wire;
        if (w?.event?.payload?.type && w.event_id)
          batch.push({ w, runId: basename(name, ".jsonl") });
      } catch {
        // a half-written line is retried because it is held in `tail` only when it lacks a newline
      }
    }
  }
  batch.sort((a, b) => a.w.timestamp.localeCompare(b.w.timestamp));
  for (const { w, runId } of batch) ingest(w, runId);
}

export type EventFilter = { projectPath?: string | null; runId?: string | null };

const matches = (r: EventRec, f: EventFilter) =>
  (!f.projectPath || r.projectPath === f.projectPath) && (!f.runId || r.runId === f.runId);

/** Newest first. `after` is the cursor of the last item already seen and returns older events. */
export function queryEvents(a: EventFilter & { first?: number | null; after?: string | null }) {
  refresh();
  const first = Math.min(Math.max(a.first ?? 50, 1), 500);
  const after = a.after ? Number(a.after) : Infinity;
  const out: EventRec[] = [];
  let more = false;
  for (let i = all.length - 1; i >= 0; i--) {
    const r = all[i]!;
    if (r.seq >= after || !matches(r, a)) continue;
    if (out.length === first) {
      more = true;
      break;
    }
    out.push(r);
  }
  return {
    edges: out.map((node) => ({ cursor: String(node.seq), node })),
    pageInfo: { hasNextPage: more, endCursor: out.length ? String(out.at(-1)!.seq) : null },
  };
}

export function trajectoryOf(runId: string): EventRec[] {
  return trajectories.get(runId) ?? [];
}

export const eventById = (id: string): EventRec | undefined => byId.get(id);

export function allIncidents(): IncidentBase[] {
  refresh();
  return incidents;
}

type Stat = { runs: Set<string>; denies: number; lastSeen: string };
let statsAt = -1;
let statsCache = new Map<string, { runs: number; denies: number; lastSeen: string }>();

/** Per project: distinct runs, denies and the newest event time, from every trajectory seen. */
export function projectStats() {
  refresh();
  if (statsAt === version) return statsCache;
  const acc = new Map<string, Stat>();
  for (const r of all) {
    if (!r.projectPath) continue;
    const s = acc.get(r.projectPath) ?? { runs: new Set(), denies: 0, lastSeen: "" };
    acc.set(r.projectPath, s);
    s.runs.add(r.runId);
    if (r.decision?.decision === "Deny") s.denies++;
    if (r.timestamp > s.lastSeen) s.lastSeen = r.timestamp;
  }
  statsCache = new Map(
    [...acc].map(([k, s]) => [k, { runs: s.runs.size, denies: s.denies, lastSeen: s.lastSeen }]),
  );
  statsAt = version;
  return statsCache;
}

function startPoller(): void {
  if (poller) return;
  poller = setInterval(() => refresh(true), 700);
}

/** New events (or decisions) as they are appended; history is not replayed. Ends when the client goes away. */
export async function* subscribe(kind: Notice["kind"], f: EventFilter): AsyncGenerator<EventRec> {
  refresh(true);
  const queue: EventRec[] = [];
  let wake: (() => void) | null = null;
  const listener = (n: Notice) => {
    if (n.kind !== kind || !matches(n.rec, f)) return;
    if (kind === "decision" && !n.rec.decision) return;
    queue.push(n.rec);
    wake?.();
  };
  listeners.add(listener);
  startPoller();
  try {
    for (;;) {
      while (queue.length) yield queue.shift()!;
      await new Promise<void>((r) => {
        wake = r;
      });
      wake = null;
    }
  } finally {
    listeners.delete(listener);
    if (!listeners.size && poller) {
      clearInterval(poller);
      poller = null;
    }
  }
}

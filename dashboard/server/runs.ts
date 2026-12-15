import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type RawEvent = {
  event_id: string;
  agent?: { id: string; provider: string; platform: string };
  timestamp: string;
  event: { category: string; payload: { type: string; data: Record<string, unknown> } };
  actor?: { id: string; actor_type: string };
  causality?: { causation_id: string | null; correlation_id: string | null };
};

export type RunSummary = {
  id: string;
  agent: { id: string; provider: string; platform: string } | null;
  startedAt: string;
  lastAt: string;
  eventCount: number;
  denyCount: number;
};

export type TranscriptItem = {
  id: string;
  timestamp: string;
  category: string;
  type: string;
  data: Record<string, unknown>;
  decision?: { decision: string; mode: string; policies: { id: string; description: string }[] };
};

const MAX_STRING = 4000;
const cache = new Map<string, { sig: string; events: RawEvent[] }>();

export function trajectoryPath(home: string, id: string): string | null {
  if (!/^[\w.-]+$/.test(id)) return null;
  const p = join(home, "trajectories", `${id}.jsonl`);
  return existsSync(p) ? p : null;
}

function readEvents(path: string): RawEvent[] {
  const st = statSync(path);
  const sig = `${st.mtimeMs}:${st.size}`;
  const hit = cache.get(path);
  if (hit?.sig === sig) return hit.events;
  const events: RawEvent[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line) as RawEvent);
    } catch {
      // a partially written tail line is picked up on the next read
    }
  }
  cache.set(path, { sig, events });
  return events;
}

const isDeny = (e: RawEvent) =>
  e.event.payload.type === "Adjudicated" && e.event.payload.data.decision === "Deny";

export function listRuns(home: string): RunSummary[] {
  const dir = join(home, "trajectories");
  if (!existsSync(dir)) return [];
  const runs: RunSummary[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".jsonl")) continue;
    const events = readEvents(join(dir, name));
    if (!events.length) continue;
    runs.push({
      id: name.slice(0, -6),
      agent: events[0]!.agent ?? null,
      startedAt: events[0]!.timestamp,
      lastAt: events[events.length - 1]!.timestamp,
      eventCount: events.length,
      denyCount: events.filter(isDeny).length,
    });
  }
  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function clip(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] =
      typeof v === "string" && v.length > MAX_STRING
        ? `${v.slice(0, MAX_STRING)}\n… (${v.length - MAX_STRING} more chars)`
        : v;
  }
  return out;
}

export function runDetail(path: string, id: string) {
  const events = readEvents(path);
  const decisions = new Map<string, TranscriptItem["decision"]>();
  for (const e of events) {
    const p = e.event.payload;
    const target = e.causality?.causation_id;
    if (p.type !== "Adjudicated" || !target) continue;
    const meta =
      (p.data.metadata as { policy_id: string; description: string }[] | undefined) ?? [];
    decisions.set(target, {
      decision: String(p.data.decision),
      mode: String(p.data.mode ?? ""),
      policies: meta.map((m) => ({ id: m.policy_id, description: m.description })),
    });
  }
  const items: TranscriptItem[] = [];
  for (const e of events) {
    const p = e.event.payload;
    if (
      p.type === "Adjudicated" &&
      e.causality?.causation_id &&
      decisions.has(e.causality.causation_id)
    )
      continue;
    const item: TranscriptItem = {
      id: e.event_id,
      timestamp: e.timestamp,
      category: e.event.category,
      type: p.type,
      data: clip(p.data),
    };
    const d = decisions.get(e.event_id);
    if (d) item.decision = d;
    items.push(item);
  }
  return {
    id,
    agent: events[0]?.agent ?? null,
    startedAt: events[0]?.timestamp ?? "",
    eventCount: events.length,
    denyCount: events.filter(isDeny).length,
    items,
  };
}

export function lineCount(path: string): number {
  return readEvents(path).length;
}

import { parse } from "yaml";
import type { RuleDetail, RuleRun, RuleSummary, RunDetail, RunSummary, Scenario, ScenarioStep, Trace } from "./types";

const KEY = "sondera.token";
const fromUrl = new URLSearchParams(location.search).get("token");
if (fromUrl) {
  sessionStorage.setItem(KEY, fromUrl);
  history.replaceState(null, "", location.pathname + location.hash);
}
const token = () => sessionStorage.getItem(KEY);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const t = token();
  if (t) headers.set("authorization", `Bearer ${t}`);
  const res = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const b = (await res.json()) as { message?: string };
      if (b.message) detail = b.message;
    } catch {
      // body was not JSON; keep the status line
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const api = {
  runs: () => request<RunSummary[]>("/api/runs"),
  run: (id: string) => request<RunDetail>(`/api/runs/${encodeURIComponent(id)}`),
  rules: () => request<RuleSummary[]>("/api/rules"),
  rule: (id: string) => request<RuleDetail>(`/api/rules/${encodeURIComponent(id)}`),
  runRule: (id: string) => request<RuleRun>(`/api/rules/${encodeURIComponent(id)}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
  streamUrl: (id: string) => `/api/runs/${encodeURIComponent(id)}/stream`,
};

export function parseScenario(text: string): Scenario {
  return (parse(text) ?? {}) as Scenario;
}

export function scenarioSteps(s: Scenario): ScenarioStep[] {
  if (s.steps?.length) return s.steps;
  return s.event ? [{ event: s.event, expect: s.expect }] : [];
}

const samples = import.meta.glob<Trace>("../samples/*.json", { eager: true, import: "default" });
export const sampleTraces: { name: string; trace: Trace }[] = Object.entries(samples)
  .map(([path, trace]) => ({ name: path.split("/").pop()!.replace(".json", ""), trace }))
  .sort((a, b) => a.name.localeCompare(b.name));

export type Explained = { trace: Trace; source: "engine" | "sample"; sampleName?: string; reason?: string };

export async function explain(step: ScenarioStep): Promise<Explained> {
  try {
    const trace = await request<Trace>("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event: step.event }),
    });
    return { trace, source: "engine" };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    const want = step.expect?.decision;
    const pick =
      sampleTraces.find((s) => s.trace.decision === want && s.trace.event?.tool === step.event.tool) ??
      sampleTraces.find((s) => s.trace.decision === want) ??
      sampleTraces[0]!;
    return { trace: pick.trace, source: "sample", sampleName: pick.name, reason };
  }
}

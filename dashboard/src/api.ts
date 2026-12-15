import type { TypedDocumentNode } from "@graphql-typed-document-node/core";
import { print } from "graphql";
import { parse } from "yaml";
import type { Explained, Scenario, ScenarioStep, Trace } from "./types";

const KEY = "sondera.token";
const fromUrl = new URLSearchParams(location.search).get("token");
if (fromUrl) {
  sessionStorage.setItem(KEY, fromUrl);
  history.replaceState(null, "", location.pathname + location.hash);
}
const headers = (): Record<string, string> => {
  const t = sessionStorage.getItem(KEY);
  return { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) };
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

type GqlBody<R> = { data?: R; errors?: { message: string; extensions?: { code?: string } }[] };

/** Runs one typed GraphQL document against the dashboard server. */
export async function gql<R, V>(doc: TypedDocumentNode<R, V>, variables?: V): Promise<R> {
  const res = await fetch("/graphql", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ query: print(doc), variables }),
  });
  let body: GqlBody<R> = {};
  try {
    body = (await res.json()) as GqlBody<R>;
  } catch {
    throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  }
  const first = body.errors?.[0];
  if (first) throw new ApiError(res.status, first.message, first.extensions?.code);
  if (!res.ok || !body.data) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return body.data;
}

/** Subscribes over server-sent events; calls `onNext` for every event. Returns a closer. */
export function subscribe<R, V>(
  doc: TypedDocumentNode<R, V>,
  variables: V,
  onNext: () => void,
  onState: (live: boolean) => void,
): () => void {
  const ctl = new AbortController();
  void (async () => {
    try {
      const res = await fetch("/graphql", {
        method: "POST",
        headers: { ...headers(), accept: "text/event-stream" },
        body: JSON.stringify({ query: print(doc), variables }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) return onState(false);
      onState(true);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        let at: number;
        while ((at = buf.indexOf("\n\n")) >= 0) {
          if (/^event: next/m.test(buf.slice(0, at))) onNext();
          buf = buf.slice(at + 2);
        }
      }
    } catch {
      // aborted or dropped: the live badge goes off
    }
    onState(false);
  })();
  return () => ctl.abort();
}

export function parseScenario(text: string): Scenario {
  return (parse(text) ?? {}) as Scenario;
}

export type ReadScenario = {
  scenario: Scenario | null;
  steps: ScenarioStep[];
  error: string | null;
};

/** Parses a scenario file without throwing: an invalid YAML file yields an error note. */
export function readScenario(text: string): ReadScenario {
  try {
    const scenario = parseScenario(text);
    return { scenario, steps: scenarioSteps(scenario), error: null };
  } catch (e) {
    return {
      scenario: null,
      steps: [],
      error: e instanceof Error ? e.message.split("\n")[0]! : String(e),
    };
  }
}

export function scenarioSteps(s: Scenario): ScenarioStep[] {
  if (s.steps?.length) return s.steps;
  return s.event ? [{ event: s.event, expect: s.expect }] : [];
}

const samples = import.meta.glob<Trace>("../samples/*.json", { eager: true, import: "default" });
export const sampleTraces: { name: string; trace: Trace }[] = Object.entries(samples)
  .map(([path, trace]) => ({ name: path.split("/").pop()!.replace(".json", ""), trace }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** The sample trace that best matches a step, used when the engine cannot answer. */
export function pickSample(step: ScenarioStep, reason: string): Explained {
  const want = step.expect?.decision;
  const pick =
    sampleTraces.find(
      (s) =>
        s.trace.decision === want &&
        (s.trace.event as { tool?: string } | null)?.tool === step.event.tool,
    ) ??
    sampleTraces.find((s) => s.trace.decision === want) ??
    sampleTraces[0]!;
  return { trace: pick.trace, source: "sample", sampleName: pick.name, reason };
}

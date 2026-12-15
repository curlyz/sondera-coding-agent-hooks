import type { ResultOf } from "@graphql-typed-document-node/core";
import type {
  ExplainMutation,
  RuleQuery,
  RulesQuery,
  RunQuery,
  RunScenariosMutation,
} from "./queries/documents";

export type RuleSummary = ResultOf<typeof RulesQuery>["rules"][number];
export type RuleDetail = NonNullable<ResultOf<typeof RuleQuery>["rule"]>;
export type RunDetail = NonNullable<ResultOf<typeof RunQuery>["run"]>;
export type TranscriptItem = RunDetail["items"][number];
export type Trace = ResultOf<typeof ExplainMutation>["explain"];
export type Stage = Trace["stages"][number];
export type RunScenario = ResultOf<typeof RunScenariosMutation>["runScenarios"][number];

export type Explained = {
  trace: Trace;
  source: "engine" | "sample";
  sampleName?: string;
  reason?: string;
};

export type ScenarioEvent = { tool: string; input: Record<string, unknown>; cwd?: string };
export type Expect = { decision: string; policies?: string[]; matched?: string[] };
export type ScenarioStep = { event: ScenarioEvent; expect?: Expect };
export type Scenario = {
  name?: string;
  draft?: boolean;
  todo?: string;
  why?: string;
  config?: { settings?: string[] };
  state?: { label?: string };
  models?: Record<string, "yes" | "no" | "unknown">;
  event?: ScenarioEvent;
  expect?: Expect;
  steps?: ScenarioStep[];
};

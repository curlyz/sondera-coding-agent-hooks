export type Agent = { id: string; provider: string; platform: string };
export type RunSummary = {
  id: string;
  agent: Agent | null;
  startedAt: string;
  lastAt: string;
  eventCount: number;
  denyCount: number;
};
export type Decision = {
  decision: string;
  mode: string;
  policies: { id: string; description: string }[];
};
export type TranscriptItem = {
  id: string;
  timestamp: string;
  category: string;
  type: string;
  data: Record<string, unknown>;
  decision?: Decision;
};
export type RunDetail = {
  id: string;
  agent: Agent | null;
  startedAt: string;
  eventCount: number;
  denyCount: number;
  items: TranscriptItem[];
};
export type RuleSummary = {
  id: string;
  description: string;
  effect: "forbid" | "permit";
  actions: string[];
  file: string;
  layout: "flat" | "folder";
  scenarioCount: number;
  hasDoc: boolean;
};
export type RuleDetail = RuleSummary & {
  source: string;
  mdx: string | null;
  scenarios: { file: string; text: string }[];
};

export type ScenarioEvent = { tool: string; input: Record<string, unknown>; cwd?: string };
export type Expect = { decision: string; policies?: string[]; matched?: string[] };
export type ScenarioStep = { event: ScenarioEvent; expect?: Expect };
export type Scenario = {
  name?: string;
  config?: { settings?: string[] };
  state?: { label?: string };
  models?: Record<string, "yes" | "no" | "unknown">;
  event?: ScenarioEvent;
  expect?: Expect;
  steps?: ScenarioStep[];
};

export type StageId = "normalize" | "signature" | "matchers" | "label" | "context" | "cedar";
export type Stage = { id: StageId; label: string; output: Record<string, any> };
export type Trace = {
  event: Record<string, unknown>;
  configs: { dir: string; hash: string }[];
  stages: Stage[];
  decision: "Allow" | "Deny" | "Escalate";
  mode: "Enforce" | "Monitor";
};

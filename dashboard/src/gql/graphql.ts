/* eslint-disable */
import type { TypedDocumentNode as DocumentNode } from "@graphql-typed-document-node/core";
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> =
  | T
  | { [P in keyof T]?: P extends " $fragmentName" | "__typename" ? T[P] : never };
export type Effect = "forbid" | "permit";

export type EventInput = {
  cwd?: string | null | undefined;
  input: unknown;
  tool: string;
};

export type IncidentOutcome =
  | "ASKED_USER"
  | "CONTINUED"
  | "RETRIED_DIFFERENTLY"
  | "STOPPED"
  | "UNKNOWN";

export type Mode = "Enforce" | "Monitor";

export type ModeSource = "DEFAULT" | "PROJECT" | "USER";

export type RuleMode = "ACTIVE" | "MONITOR" | "OFF";

export type StageId = "cedar" | "context" | "label" | "matchers" | "normalize" | "signature";

export type Verdict = "Allow" | "Deny" | "Escalate";

export type RulesQueryVariables = Exact<{ [key: string]: never }>;

export type RulesQuery = {
  rules: Array<{
    id: string;
    title: string;
    description: string;
    effect: Effect;
    actions: Array<string>;
    severity: string | null;
    category: Array<string>;
    file: string;
    layout: string;
    hasDoc: boolean;
    needs: Array<string>;
    scenarioCount: number;
    realCount: number;
    draftCount: number;
    todoCount: number;
  }>;
};

export type RuleQueryVariables = Exact<{
  id: string | number;
}>;

export type RuleQuery = {
  rule: {
    id: string;
    title: string;
    description: string;
    effect: Effect;
    actions: Array<string>;
    severity: string | null;
    category: Array<string>;
    file: string;
    layout: string;
    hasDoc: boolean;
    needs: Array<string>;
    scenarioCount: number;
    realCount: number;
    draftCount: number;
    todoCount: number;
    cedar: string;
    mdx: string | null;
    scenarios: Array<{
      file: string;
      name: string | null;
      draft: boolean;
      todo: string | null;
      text: string;
    }>;
  } | null;
};

export type CoverageQueryVariables = Exact<{ [key: string]: never }>;

export type CoverageQuery = {
  coverage: {
    rules: number;
    real: number;
    draft: number;
    todo: number;
    withoutDoc: number;
    rows: Array<{
      id: string;
      category: Array<string>;
      realCount: number;
      draftCount: number;
      todoCount: number;
      hasDoc: boolean;
      needs: Array<string>;
    }>;
  };
};

export type RunsQueryVariables = Exact<{ [key: string]: never }>;

export type RunsQuery = {
  runs: {
    edges: Array<{
      node: {
        id: string;
        startedAt: string;
        lastAt: string;
        eventCount: number;
        denyCount: number;
        agent: { id: string; provider: string; platform: string } | null;
      };
    }>;
  };
};

export type RunQueryVariables = Exact<{
  id: string | number;
}>;

export type RunQuery = {
  run: {
    id: string;
    startedAt: string;
    eventCount: number;
    denyCount: number;
    agent: { id: string; provider: string; platform: string } | null;
    items: Array<{
      id: string;
      timestamp: string;
      category: string;
      type: string;
      data: unknown;
      decision: {
        decision: Verdict;
        mode: string | null;
        policies: Array<{ id: string; description: string }>;
      } | null;
    }>;
  } | null;
};

export type ExplainMutationVariables = Exact<{
  event: EventInput;
}>;

export type ExplainMutation = {
  explain: {
    event: unknown;
    decision: Verdict;
    mode: Mode;
    configs: Array<{ dir: string; hash: string }>;
    stages: Array<{ id: StageId; label: string; output: unknown }>;
  };
};

export type RunScenariosMutationVariables = Exact<{
  ruleId: string | number;
}>;

export type RunScenariosMutation = {
  runScenarios: Array<{
    file: string;
    name: string;
    draft: boolean;
    passed: boolean;
    status: string;
    error: string | null;
    steps: Array<{
      index: number;
      decision: Verdict;
      expected: Verdict | null;
      determining: Array<string>;
      failures: Array<string>;
    }>;
  }>;
};

export type RunEventsSubscriptionVariables = Exact<{
  runId?: string | number | null | undefined;
}>;

export type RunEventsSubscription = { events: { id: string } };

export type ProjectEventsSubscriptionVariables = Exact<{
  projectPath?: string | null | undefined;
}>;

export type ProjectEventsSubscription = { events: { id: string } };

export type ActivityQueryVariables = Exact<{
  projectPath?: string | null | undefined;
}>;

export type ActivityQuery = {
  events: {
    edges: Array<{
      node: {
        id: string;
        timestamp: string;
        agent: string | null;
        type: string;
        category: string;
        data: unknown;
        projectPath: string | null;
        decision: {
          decision: Verdict;
          mode: string | null;
          policies: Array<{ id: string; description: string }>;
        } | null;
      };
    }>;
  };
};

export type ProjectsQueryVariables = Exact<{
  search?: string | null | undefined;
}>;

export type ProjectsQuery = {
  projects: Array<{
    path: string;
    name: string;
    kind: string;
    hasSondera: boolean;
    pinned: boolean;
    lastSeen: string | null;
    runs: number;
    denies: number;
  }>;
};

export type RuleStatesQueryVariables = Exact<{
  projectPath?: string | null | undefined;
}>;

export type RuleStatesQuery = {
  ruleStates: Array<{
    ruleId: string;
    mode: RuleMode;
    source: ModeSource;
    locked: boolean;
    savedIn: string | null;
  }>;
};

export type SetRuleModeMutationVariables = Exact<{
  path: string;
  ruleId: string | number;
  mode?: RuleMode | null | undefined;
}>;

export type SetRuleModeMutation = {
  setProjectRuleMode: {
    ruleId: string;
    mode: RuleMode;
    source: ModeSource;
    locked: boolean;
    savedIn: string | null;
  };
};

export type ResetProjectMutationVariables = Exact<{
  path: string;
}>;

export type ResetProjectMutation = {
  resetProject: Array<{
    ruleId: string;
    mode: RuleMode;
    source: ModeSource;
    locked: boolean;
    savedIn: string | null;
  }>;
};

export type PinProjectMutationVariables = Exact<{
  path: string;
  pinned: boolean;
}>;

export type PinProjectMutation = { pinProject: { path: string; pinned: boolean } };

export type RuleIncidentsQueryVariables = Exact<{
  ruleId: string | number;
  project?: string | number | null | undefined;
}>;

export type RuleIncidentsQuery = {
  incidents: {
    totalCount: number;
    edges: Array<{
      node: {
        id: string;
        at: string;
        ruleIds: Array<string>;
        mode: string;
        enforced: boolean;
        cwd: string | null;
        agent: string;
        sessionId: string;
        action: unknown;
        reason: string;
        outcome: IncidentOutcome;
        falsePositive: boolean;
        decision: { decision: Verdict; mode: string | null };
        project: { path: string; name: string } | null;
        conversation: Array<{ role: string; text: string }>;
      };
    }>;
  };
};

export type IncidentStatsQueryVariables = Exact<{
  ruleId: string | number;
  project?: string | number | null | undefined;
}>;

export type IncidentStatsQuery = {
  rule: { incidentStats: { total: number; perDay: Array<{ day: string; count: number }> } } | null;
};

export type RuleIncidentCountsQueryVariables = Exact<{
  project?: string | number | null | undefined;
}>;

export type RuleIncidentCountsQuery = {
  rules: Array<{
    id: string;
    incidentStats: { total: number; perDay: Array<{ day: string; count: number }> };
  }>;
};

export type ProjectIncidentsQueryVariables = Exact<{
  path: string;
  project: string | number;
}>;

export type ProjectIncidentsQuery = {
  project: { path: string; name: string; kind: string; runs: number; denies: number } | null;
  incidents: {
    totalCount: number;
    edges: Array<{
      node: {
        id: string;
        at: string;
        ruleIds: Array<string>;
        mode: string;
        enforced: boolean;
        cwd: string | null;
        agent: string;
        sessionId: string;
        action: unknown;
        reason: string;
        outcome: IncidentOutcome;
        falsePositive: boolean;
        rule: { id: string; title: string };
        decision: { decision: Verdict; mode: string | null };
        project: { path: string; name: string } | null;
        conversation: Array<{ role: string; text: string }>;
      };
    }>;
  };
};

export type MarkFalsePositiveMutationVariables = Exact<{
  id: string | number;
  value: boolean;
}>;

export type MarkFalsePositiveMutation = {
  markIncidentFalsePositive: { id: string; falsePositive: boolean };
};

export const RulesDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Rules" },
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "rules" },
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "id" } },
                { kind: "Field", name: { kind: "Name", value: "title" } },
                { kind: "Field", name: { kind: "Name", value: "description" } },
                { kind: "Field", name: { kind: "Name", value: "effect" } },
                { kind: "Field", name: { kind: "Name", value: "actions" } },
                { kind: "Field", name: { kind: "Name", value: "severity" } },
                { kind: "Field", name: { kind: "Name", value: "category" } },
                { kind: "Field", name: { kind: "Name", value: "file" } },
                { kind: "Field", name: { kind: "Name", value: "layout" } },
                { kind: "Field", name: { kind: "Name", value: "hasDoc" } },
                { kind: "Field", name: { kind: "Name", value: "needs" } },
                { kind: "Field", name: { kind: "Name", value: "scenarioCount" } },
                { kind: "Field", name: { kind: "Name", value: "realCount" } },
                { kind: "Field", name: { kind: "Name", value: "draftCount" } },
                { kind: "Field", name: { kind: "Name", value: "todoCount" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RulesQuery, RulesQueryVariables>;
export const RuleDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Rule" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "id" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "rule" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "id" },
                value: { kind: "Variable", name: { kind: "Name", value: "id" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "id" } },
                { kind: "Field", name: { kind: "Name", value: "title" } },
                { kind: "Field", name: { kind: "Name", value: "description" } },
                { kind: "Field", name: { kind: "Name", value: "effect" } },
                { kind: "Field", name: { kind: "Name", value: "actions" } },
                { kind: "Field", name: { kind: "Name", value: "severity" } },
                { kind: "Field", name: { kind: "Name", value: "category" } },
                { kind: "Field", name: { kind: "Name", value: "file" } },
                { kind: "Field", name: { kind: "Name", value: "layout" } },
                { kind: "Field", name: { kind: "Name", value: "hasDoc" } },
                { kind: "Field", name: { kind: "Name", value: "needs" } },
                { kind: "Field", name: { kind: "Name", value: "scenarioCount" } },
                { kind: "Field", name: { kind: "Name", value: "realCount" } },
                { kind: "Field", name: { kind: "Name", value: "draftCount" } },
                { kind: "Field", name: { kind: "Name", value: "todoCount" } },
                { kind: "Field", name: { kind: "Name", value: "cedar" } },
                { kind: "Field", name: { kind: "Name", value: "mdx" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "scenarios" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "file" } },
                      { kind: "Field", name: { kind: "Name", value: "name" } },
                      { kind: "Field", name: { kind: "Name", value: "draft" } },
                      { kind: "Field", name: { kind: "Name", value: "todo" } },
                      { kind: "Field", name: { kind: "Name", value: "text" } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RuleQuery, RuleQueryVariables>;
export const CoverageDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Coverage" },
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "coverage" },
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "rules" } },
                { kind: "Field", name: { kind: "Name", value: "real" } },
                { kind: "Field", name: { kind: "Name", value: "draft" } },
                { kind: "Field", name: { kind: "Name", value: "todo" } },
                { kind: "Field", name: { kind: "Name", value: "withoutDoc" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "rows" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "id" } },
                      { kind: "Field", name: { kind: "Name", value: "category" } },
                      { kind: "Field", name: { kind: "Name", value: "realCount" } },
                      { kind: "Field", name: { kind: "Name", value: "draftCount" } },
                      { kind: "Field", name: { kind: "Name", value: "todoCount" } },
                      { kind: "Field", name: { kind: "Name", value: "hasDoc" } },
                      { kind: "Field", name: { kind: "Name", value: "needs" } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<CoverageQuery, CoverageQueryVariables>;
export const RunsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Runs" },
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "runs" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "first" },
                value: { kind: "IntValue", value: "200" },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                {
                  kind: "Field",
                  name: { kind: "Name", value: "edges" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "node" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "id" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "agent" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "id" } },
                                  { kind: "Field", name: { kind: "Name", value: "provider" } },
                                  { kind: "Field", name: { kind: "Name", value: "platform" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "startedAt" } },
                            { kind: "Field", name: { kind: "Name", value: "lastAt" } },
                            { kind: "Field", name: { kind: "Name", value: "eventCount" } },
                            { kind: "Field", name: { kind: "Name", value: "denyCount" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RunsQuery, RunsQueryVariables>;
export const RunDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Run" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "id" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "run" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "id" },
                value: { kind: "Variable", name: { kind: "Name", value: "id" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "id" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "agent" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "id" } },
                      { kind: "Field", name: { kind: "Name", value: "provider" } },
                      { kind: "Field", name: { kind: "Name", value: "platform" } },
                    ],
                  },
                },
                { kind: "Field", name: { kind: "Name", value: "startedAt" } },
                { kind: "Field", name: { kind: "Name", value: "eventCount" } },
                { kind: "Field", name: { kind: "Name", value: "denyCount" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "items" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "id" } },
                      { kind: "Field", name: { kind: "Name", value: "timestamp" } },
                      { kind: "Field", name: { kind: "Name", value: "category" } },
                      { kind: "Field", name: { kind: "Name", value: "type" } },
                      { kind: "Field", name: { kind: "Name", value: "data" } },
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "decision" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "decision" } },
                            { kind: "Field", name: { kind: "Name", value: "mode" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "policies" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "id" } },
                                  { kind: "Field", name: { kind: "Name", value: "description" } },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RunQuery, RunQueryVariables>;
export const ExplainDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "Explain" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "event" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "EventInput" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "explain" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "event" },
                value: { kind: "Variable", name: { kind: "Name", value: "event" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "event" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "configs" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "dir" } },
                      { kind: "Field", name: { kind: "Name", value: "hash" } },
                    ],
                  },
                },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "stages" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "id" } },
                      { kind: "Field", name: { kind: "Name", value: "label" } },
                      { kind: "Field", name: { kind: "Name", value: "output" } },
                    ],
                  },
                },
                { kind: "Field", name: { kind: "Name", value: "decision" } },
                { kind: "Field", name: { kind: "Name", value: "mode" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ExplainMutation, ExplainMutationVariables>;
export const RunScenariosDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "RunScenarios" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "runScenarios" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "ruleId" },
                value: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "file" } },
                { kind: "Field", name: { kind: "Name", value: "name" } },
                { kind: "Field", name: { kind: "Name", value: "draft" } },
                { kind: "Field", name: { kind: "Name", value: "passed" } },
                { kind: "Field", name: { kind: "Name", value: "status" } },
                { kind: "Field", name: { kind: "Name", value: "error" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "steps" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "index" } },
                      { kind: "Field", name: { kind: "Name", value: "decision" } },
                      { kind: "Field", name: { kind: "Name", value: "expected" } },
                      { kind: "Field", name: { kind: "Name", value: "determining" } },
                      { kind: "Field", name: { kind: "Name", value: "failures" } },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RunScenariosMutation, RunScenariosMutationVariables>;
export const RunEventsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "subscription",
      name: { kind: "Name", value: "RunEvents" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "runId" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "events" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "runId" },
                value: { kind: "Variable", name: { kind: "Name", value: "runId" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [{ kind: "Field", name: { kind: "Name", value: "id" } }],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RunEventsSubscription, RunEventsSubscriptionVariables>;
export const ProjectEventsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "subscription",
      name: { kind: "Name", value: "ProjectEvents" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "events" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "projectPath" },
                value: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [{ kind: "Field", name: { kind: "Name", value: "id" } }],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ProjectEventsSubscription, ProjectEventsSubscriptionVariables>;
export const ActivityDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Activity" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "events" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "first" },
                value: { kind: "IntValue", value: "80" },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "projectPath" },
                value: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                {
                  kind: "Field",
                  name: { kind: "Name", value: "edges" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "node" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "id" } },
                            { kind: "Field", name: { kind: "Name", value: "timestamp" } },
                            { kind: "Field", name: { kind: "Name", value: "agent" } },
                            { kind: "Field", name: { kind: "Name", value: "type" } },
                            { kind: "Field", name: { kind: "Name", value: "category" } },
                            { kind: "Field", name: { kind: "Name", value: "data" } },
                            { kind: "Field", name: { kind: "Name", value: "projectPath" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "decision" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "decision" } },
                                  { kind: "Field", name: { kind: "Name", value: "mode" } },
                                  {
                                    kind: "Field",
                                    name: { kind: "Name", value: "policies" },
                                    selectionSet: {
                                      kind: "SelectionSet",
                                      selections: [
                                        { kind: "Field", name: { kind: "Name", value: "id" } },
                                        {
                                          kind: "Field",
                                          name: { kind: "Name", value: "description" },
                                        },
                                      ],
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ActivityQuery, ActivityQueryVariables>;
export const ProjectsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "Projects" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "search" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "projects" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "search" },
                value: { kind: "Variable", name: { kind: "Name", value: "search" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "path" } },
                { kind: "Field", name: { kind: "Name", value: "name" } },
                { kind: "Field", name: { kind: "Name", value: "kind" } },
                { kind: "Field", name: { kind: "Name", value: "hasSondera" } },
                { kind: "Field", name: { kind: "Name", value: "pinned" } },
                { kind: "Field", name: { kind: "Name", value: "lastSeen" } },
                { kind: "Field", name: { kind: "Name", value: "runs" } },
                { kind: "Field", name: { kind: "Name", value: "denies" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ProjectsQuery, ProjectsQueryVariables>;
export const RuleStatesDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "RuleStates" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "ruleStates" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "projectPath" },
                value: { kind: "Variable", name: { kind: "Name", value: "projectPath" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "ruleId" } },
                { kind: "Field", name: { kind: "Name", value: "mode" } },
                { kind: "Field", name: { kind: "Name", value: "source" } },
                { kind: "Field", name: { kind: "Name", value: "locked" } },
                { kind: "Field", name: { kind: "Name", value: "savedIn" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RuleStatesQuery, RuleStatesQueryVariables>;
export const SetRuleModeDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "SetRuleMode" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "path" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "mode" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "RuleMode" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "setProjectRuleMode" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "path" },
                value: { kind: "Variable", name: { kind: "Name", value: "path" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "ruleId" },
                value: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "mode" },
                value: { kind: "Variable", name: { kind: "Name", value: "mode" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "ruleId" } },
                { kind: "Field", name: { kind: "Name", value: "mode" } },
                { kind: "Field", name: { kind: "Name", value: "source" } },
                { kind: "Field", name: { kind: "Name", value: "locked" } },
                { kind: "Field", name: { kind: "Name", value: "savedIn" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<SetRuleModeMutation, SetRuleModeMutationVariables>;
export const ResetProjectDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "ResetProject" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "path" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "resetProject" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "path" },
                value: { kind: "Variable", name: { kind: "Name", value: "path" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "ruleId" } },
                { kind: "Field", name: { kind: "Name", value: "mode" } },
                { kind: "Field", name: { kind: "Name", value: "source" } },
                { kind: "Field", name: { kind: "Name", value: "locked" } },
                { kind: "Field", name: { kind: "Name", value: "savedIn" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ResetProjectMutation, ResetProjectMutationVariables>;
export const PinProjectDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "PinProject" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "path" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "pinned" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "Boolean" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "pinProject" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "path" },
                value: { kind: "Variable", name: { kind: "Name", value: "path" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "pinned" },
                value: { kind: "Variable", name: { kind: "Name", value: "pinned" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "path" } },
                { kind: "Field", name: { kind: "Name", value: "pinned" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<PinProjectMutation, PinProjectMutationVariables>;
export const RuleIncidentsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "RuleIncidents" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "project" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "incidents" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "ruleId" },
                value: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "project" },
                value: { kind: "Variable", name: { kind: "Name", value: "project" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "first" },
                value: { kind: "IntValue", value: "100" },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "totalCount" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "edges" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "node" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "id" } },
                            { kind: "Field", name: { kind: "Name", value: "at" } },
                            { kind: "Field", name: { kind: "Name", value: "ruleIds" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "decision" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "decision" } },
                                  { kind: "Field", name: { kind: "Name", value: "mode" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "mode" } },
                            { kind: "Field", name: { kind: "Name", value: "enforced" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "project" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "path" } },
                                  { kind: "Field", name: { kind: "Name", value: "name" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "cwd" } },
                            { kind: "Field", name: { kind: "Name", value: "agent" } },
                            { kind: "Field", name: { kind: "Name", value: "sessionId" } },
                            { kind: "Field", name: { kind: "Name", value: "action" } },
                            { kind: "Field", name: { kind: "Name", value: "reason" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "conversation" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "role" } },
                                  { kind: "Field", name: { kind: "Name", value: "text" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "outcome" } },
                            { kind: "Field", name: { kind: "Name", value: "falsePositive" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RuleIncidentsQuery, RuleIncidentsQueryVariables>;
export const IncidentStatsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "IncidentStats" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "project" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "rule" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "id" },
                value: { kind: "Variable", name: { kind: "Name", value: "ruleId" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                {
                  kind: "Field",
                  name: { kind: "Name", value: "incidentStats" },
                  arguments: [
                    {
                      kind: "Argument",
                      name: { kind: "Name", value: "project" },
                      value: { kind: "Variable", name: { kind: "Name", value: "project" } },
                    },
                  ],
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "total" } },
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "perDay" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "day" } },
                            { kind: "Field", name: { kind: "Name", value: "count" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<IncidentStatsQuery, IncidentStatsQueryVariables>;
export const RuleIncidentCountsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "RuleIncidentCounts" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "project" } },
          type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "rules" },
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "id" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "incidentStats" },
                  arguments: [
                    {
                      kind: "Argument",
                      name: { kind: "Name", value: "project" },
                      value: { kind: "Variable", name: { kind: "Name", value: "project" } },
                    },
                  ],
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      { kind: "Field", name: { kind: "Name", value: "total" } },
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "perDay" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "day" } },
                            { kind: "Field", name: { kind: "Name", value: "count" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<RuleIncidentCountsQuery, RuleIncidentCountsQueryVariables>;
export const ProjectIncidentsDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "query",
      name: { kind: "Name", value: "ProjectIncidents" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "path" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "String" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "project" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "project" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "path" },
                value: { kind: "Variable", name: { kind: "Name", value: "path" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "path" } },
                { kind: "Field", name: { kind: "Name", value: "name" } },
                { kind: "Field", name: { kind: "Name", value: "kind" } },
                { kind: "Field", name: { kind: "Name", value: "runs" } },
                { kind: "Field", name: { kind: "Name", value: "denies" } },
              ],
            },
          },
          {
            kind: "Field",
            name: { kind: "Name", value: "incidents" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "project" },
                value: { kind: "Variable", name: { kind: "Name", value: "project" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "first" },
                value: { kind: "IntValue", value: "100" },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "totalCount" } },
                {
                  kind: "Field",
                  name: { kind: "Name", value: "edges" },
                  selectionSet: {
                    kind: "SelectionSet",
                    selections: [
                      {
                        kind: "Field",
                        name: { kind: "Name", value: "node" },
                        selectionSet: {
                          kind: "SelectionSet",
                          selections: [
                            { kind: "Field", name: { kind: "Name", value: "id" } },
                            { kind: "Field", name: { kind: "Name", value: "at" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "rule" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "id" } },
                                  { kind: "Field", name: { kind: "Name", value: "title" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "ruleIds" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "decision" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "decision" } },
                                  { kind: "Field", name: { kind: "Name", value: "mode" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "mode" } },
                            { kind: "Field", name: { kind: "Name", value: "enforced" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "project" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "path" } },
                                  { kind: "Field", name: { kind: "Name", value: "name" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "cwd" } },
                            { kind: "Field", name: { kind: "Name", value: "agent" } },
                            { kind: "Field", name: { kind: "Name", value: "sessionId" } },
                            { kind: "Field", name: { kind: "Name", value: "action" } },
                            { kind: "Field", name: { kind: "Name", value: "reason" } },
                            {
                              kind: "Field",
                              name: { kind: "Name", value: "conversation" },
                              selectionSet: {
                                kind: "SelectionSet",
                                selections: [
                                  { kind: "Field", name: { kind: "Name", value: "role" } },
                                  { kind: "Field", name: { kind: "Name", value: "text" } },
                                ],
                              },
                            },
                            { kind: "Field", name: { kind: "Name", value: "outcome" } },
                            { kind: "Field", name: { kind: "Name", value: "falsePositive" } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<ProjectIncidentsQuery, ProjectIncidentsQueryVariables>;
export const MarkFalsePositiveDocument = {
  kind: "Document",
  definitions: [
    {
      kind: "OperationDefinition",
      operation: "mutation",
      name: { kind: "Name", value: "MarkFalsePositive" },
      variableDefinitions: [
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "id" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "ID" } },
          },
        },
        {
          kind: "VariableDefinition",
          variable: { kind: "Variable", name: { kind: "Name", value: "value" } },
          type: {
            kind: "NonNullType",
            type: { kind: "NamedType", name: { kind: "Name", value: "Boolean" } },
          },
        },
      ],
      selectionSet: {
        kind: "SelectionSet",
        selections: [
          {
            kind: "Field",
            name: { kind: "Name", value: "markIncidentFalsePositive" },
            arguments: [
              {
                kind: "Argument",
                name: { kind: "Name", value: "id" },
                value: { kind: "Variable", name: { kind: "Name", value: "id" } },
              },
              {
                kind: "Argument",
                name: { kind: "Name", value: "value" },
                value: { kind: "Variable", name: { kind: "Name", value: "value" } },
              },
            ],
            selectionSet: {
              kind: "SelectionSet",
              selections: [
                { kind: "Field", name: { kind: "Name", value: "id" } },
                { kind: "Field", name: { kind: "Name", value: "falsePositive" } },
              ],
            },
          },
        ],
      },
    },
  ],
} as unknown as DocumentNode<MarkFalsePositiveMutation, MarkFalsePositiveMutationVariables>;

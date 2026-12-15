export const queryKeys = {
  rules: () => ["rules"] as const,
  rule: (id: string) => ["rules", id] as const,
  coverage: () => ["coverage"] as const,
  runs: () => ["runs"] as const,
  run: (id: string) => ["runs", id] as const,
  explain: (event: unknown) => ["explain", event] as const,
  projects: (search: string) => ["projects", search] as const,
  ruleStates: (project: string | null) => ["ruleStates", project] as const,
  incidents: (ruleId: string, project: string | null) => ["incidents", ruleId, project] as const,
  incidentStats: (ruleId: string, project: string | null) =>
    ["incidentStats", ruleId, project] as const,
};

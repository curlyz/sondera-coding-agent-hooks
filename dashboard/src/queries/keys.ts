export const queryKeys = {
  rules: () => ["rules"] as const,
  rule: (id: string) => ["rules", id] as const,
  coverage: () => ["coverage"] as const,
  runs: () => ["runs"] as const,
  run: (id: string) => ["runs", id] as const,
  explain: (event: unknown) => ["explain", event] as const,
  ruleIncidentCounts: (project: string | null) => ["ruleIncidentCounts", project] as const,
  projectIncidents: (project: string) => ["projectIncidents", project] as const,
  activity: (project: string | null) => ["activity", project] as const,
  projects: (search: string) => ["projects", search] as const,
  ruleStates: (project: string | null) => ["ruleStates", project] as const,
  incidents: (ruleId: string, project: string | null) => ["incidents", ruleId, project] as const,
  incidentStats: (ruleId: string, project: string | null) =>
    ["incidentStats", ruleId, project] as const,
};

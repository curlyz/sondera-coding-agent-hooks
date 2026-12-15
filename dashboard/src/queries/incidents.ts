import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gql } from "@/api";
import {
  IncidentStatsQuery,
  MarkFalsePositiveMutation,
  ProjectIncidentsQuery,
  RuleIncidentCountsQuery,
  RuleIncidentsQuery,
} from "./documents";
import { queryKeys } from "./keys";
import type { ResultOf } from "@graphql-typed-document-node/core";

export type Incident = ResultOf<typeof RuleIncidentsQuery>["incidents"]["edges"][number]["node"];

export const useIncidents = (ruleId: string, project: string | null) =>
  useQuery({
    queryKey: queryKeys.incidents(ruleId, project),
    queryFn: async () =>
      (await gql(RuleIncidentsQuery, { ruleId, project })).incidents.edges.map((e) => e.node),
  });

export const useIncidentStats = (ruleId: string, project: string | null) =>
  useQuery({
    queryKey: queryKeys.incidentStats(ruleId, project),
    queryFn: async () =>
      (await gql(IncidentStatsQuery, { ruleId, project })).rule?.incidentStats ?? null,
  });

/** Incident totals and a dense last-N-days series per rule, for the rules table. */
export const useRuleIncidentCounts = (project: string | null) =>
  useQuery({
    queryKey: queryKeys.ruleIncidentCounts(project),
    queryFn: async () => {
      const { rules } = await gql(RuleIncidentCountsQuery, { project });
      const today = Date.now();
      return new Map(
        rules.map((r) => {
          const byDay = new Map(r.incidentStats.perDay.map((d) => [d.day, d.count]));
          const series = Array.from({ length: 14 }, (_, i) => {
            const day = new Date(today - (13 - i) * 86_400_000).toISOString().slice(0, 10);
            return byDay.get(day) ?? 0;
          });
          return [r.id, { total: r.incidentStats.total, series }] as const;
        }),
      );
    },
  });

export const useProjectIncidents = (project: string) =>
  useQuery({
    queryKey: queryKeys.projectIncidents(project),
    queryFn: () => gql(ProjectIncidentsQuery, { path: project, project }),
  });

export function useMarkFalsePositive(ruleId: string, project: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; value: boolean }) => gql(MarkFalsePositiveMutation, v),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.incidents(ruleId, project) });
      void client.invalidateQueries({ queryKey: ["projectIncidents"] });
    },
  });
}

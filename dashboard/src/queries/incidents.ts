import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gql } from "@/api";
import { IncidentStatsQuery, MarkFalsePositiveMutation, RuleIncidentsQuery } from "./documents";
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

export function useMarkFalsePositive(ruleId: string, project: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; value: boolean }) => gql(MarkFalsePositiveMutation, v),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.incidents(ruleId, project) }),
  });
}

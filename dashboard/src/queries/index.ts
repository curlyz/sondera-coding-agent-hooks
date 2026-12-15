import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ResultOf } from "@graphql-typed-document-node/core";
import type { RuleMode } from "@/gql/graphql";
import { ApiError, gql, pickSample } from "@/api";
import type { Explained, ScenarioStep } from "@/types";
import {
  CoverageQuery,
  PinProjectMutation,
  ProjectsQuery,
  ResetProjectMutation,
  RuleStatesQuery,
  SetRuleModeMutation,
  ExplainMutation,
  RuleQuery,
  RulesQuery,
  RunQuery,
  RunScenariosMutation,
  RunsQuery,
} from "./documents";
import { queryKeys } from "./keys";

export const useRules = () =>
  useQuery({
    queryKey: queryKeys.rules(),
    queryFn: async () => (await gql(RulesQuery)).rules,
    staleTime: 5000,
  });

export const useRule = (id: string) =>
  useQuery({
    queryKey: queryKeys.rule(id),
    queryFn: async () => {
      const { rule } = await gql(RuleQuery, { id });
      if (!rule) throw new ApiError(404, `rule ${id} not found`);
      return rule;
    },
  });

export const useCoverage = () =>
  useQuery({
    queryKey: queryKeys.coverage(),
    queryFn: async () => (await gql(CoverageQuery)).coverage,
  });

export const useRuns = () =>
  useQuery({
    queryKey: queryKeys.runs(),
    queryFn: async () => (await gql(RunsQuery)).runs.edges.map((e) => e.node),
  });

export const useRunDetail = (id: string) =>
  useQuery({
    queryKey: queryKeys.run(id),
    queryFn: async () => {
      const { run } = await gql(RunQuery, { id });
      if (!run) throw new ApiError(404, `run ${id} not found`);
      return run;
    },
  });

export const useRunScenarios = (ruleId: string) =>
  useMutation({
    mutationFn: async () => (await gql(RunScenariosMutation, { ruleId })).runScenarios,
  });

/** Explains a step through the engine; falls back to a sample trace (with a visible note) when it cannot. */
export const useExplain = (step: ScenarioStep | null) =>
  useQuery({
    queryKey: queryKeys.explain(step?.event),
    enabled: step !== null,
    staleTime: Infinity,
    queryFn: async (): Promise<Explained> => {
      try {
        const { explain } = await gql(ExplainMutation, {
          event: { tool: step!.event.tool, input: step!.event.input, cwd: step!.event.cwd },
        });
        return { trace: explain, source: "engine" };
      } catch (e) {
        return pickSample(step!, e instanceof Error ? e.message : String(e));
      }
    },
  });

export const useProjects = (search: string) =>
  useQuery({
    queryKey: queryKeys.projects(search),
    queryFn: async () => (await gql(ProjectsQuery, { search: search || null })).projects,
  });

export const useRuleStates = (project: string | null) =>
  useQuery({
    queryKey: queryKeys.ruleStates(project),
    queryFn: async () => (await gql(RuleStatesQuery, { projectPath: project })).ruleStates,
  });

export const usePinProject = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { path: string; pinned: boolean }) => gql(PinProjectMutation, v),
    onSuccess: () => client.invalidateQueries({ queryKey: ["projects"] }),
  });
};

type RuleState = ResultOf<typeof RuleStatesQuery>["ruleStates"][number];

/** Sets (or, with mode null, resets) one rule's mode for a project; the table updates at once and the toast can undo. */
export function useSetRuleMode(project: string | null) {
  const client = useQueryClient();
  const key = queryKeys.ruleStates(project);
  return useMutation({
    mutationFn: (v: { ruleId: string; mode: RuleMode | null }) =>
      gql(SetRuleModeMutation, { path: project!, ruleId: v.ruleId, mode: v.mode }),
    onMutate: async (v) => {
      await client.cancelQueries({ queryKey: key });
      const prev = client.getQueryData<RuleState[]>(key);
      client.setQueryData<RuleState[]>(key, (rows) =>
        rows?.map((r) =>
          r.ruleId === v.ruleId
            ? { ...r, mode: v.mode ?? r.mode, source: v.mode ? "PROJECT" : "DEFAULT" }
            : r,
        ),
      );
      return { prev };
    },
    onSuccess: (r, v, ctx) => {
      const before = ctx?.prev?.find((x) => x.ruleId === v.ruleId);
      const saved = r.setProjectRuleMode.savedIn ?? "~/.sondera/projects.toml";
      toast(v.mode ? `${v.ruleId}: ${v.mode.toLowerCase()}` : `${v.ruleId}: back to default`, {
        description: `Saved in ${saved}`,
        duration: 8000,
        action: {
          label: "Undo",
          onClick: () => {
            const mode = before?.source === "PROJECT" ? before.mode : null;
            void gql(SetRuleModeMutation, { path: project!, ruleId: v.ruleId, mode }).then(() =>
              client.invalidateQueries({ queryKey: key }),
            );
          },
        },
      });
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) client.setQueryData(key, ctx.prev);
      toast.error(e.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}

export const useResetProject = (project: string | null) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => gql(ResetProjectMutation, { path: project! }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.ruleStates(project) }),
  });
};

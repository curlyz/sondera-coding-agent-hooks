import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GraphQLError, GraphQLScalarType, valueFromASTUntyped } from "graphql";
import { createSchema, createYoga } from "graphql-yoga";
import { EngineError, explain, runRule } from "./engine";
import { loadRegistry, loadRules, type RuleDetail } from "./rules";
import { basename } from "node:path";
import { queryEvents, subscribe } from "./events";
import {
  getIncident,
  incidentStats,
  markFalsePositive,
  queryIncidents,
  type IncidentView,
} from "./incidents";
import { addProjectRoot, getProject, listProjects, pinProject } from "./projects";
import { resetProject, ruleStates, setProjectRuleMode, type RuleModeName } from "./rulestate";
import { countKinds, parseScenario } from "./scenarios";
import { splitSections } from "./sections";
import { listRuns, runDetail, trajectoryPath } from "./runs";

type Ctx = { home: string; policies: string; engine: boolean };

const JSONScalar = new GraphQLScalarType({
  name: "JSON",
  serialize: (v) => v,
  parseValue: (v) => v,
  parseLiteral: (ast, vars) => valueFromASTUntyped(ast, vars),
});

const fail = (e: unknown): never => {
  if (e instanceof EngineError)
    throw new GraphQLError(e.message, { extensions: { code: e.code, status: e.status } });
  throw e;
};

/** A rule removed from the registry still has history; its incidents resolve to a placeholder. */
function stubRule(i: IncidentView): RuleDetail {
  const description = i.decision.policies.find((p) => p.id === i.ruleId)?.description ?? "";
  return {
    id: i.ruleId,
    description,
    effect: "forbid",
    actions: [],
    file: "",
    layout: "folder",
    category: [],
    title: i.ruleId,
    severity: null,
    scenarioCount: 0,
    realCount: 0,
    draftCount: 0,
    todoCount: 0,
    hasDoc: false,
    needs: [],
    source: "",
    mdx: null,
    scenarios: [],
  };
}

const resolvers = {
  JSON: JSONScalar,
  Query: {
    rules: (_: unknown, a: { category?: string[]; effect?: string; text?: string }, c: Ctx) => {
      const text = a.text?.toLowerCase();
      return loadRules(c.policies).filter(
        (r) =>
          (!a.category?.length || a.category.every((seg, i) => r.category[i] === seg)) &&
          (!a.effect || r.effect === a.effect) &&
          (!text ||
            `${r.id} ${r.title} ${r.description} ${r.category.join("/")}`
              .toLowerCase()
              .includes(text)),
      );
    },
    rule: (_: unknown, a: { id: string }, c: Ctx) =>
      loadRules(c.policies).find((r) => r.id === a.id) ?? null,
    categories: (_: unknown, __: unknown, c: Ctx) => {
      const counts = new Map<string, number>();
      for (const r of loadRules(c.policies)) {
        r.category.forEach((_seg, i) => {
          const key = r.category.slice(0, i + 1).join("/");
          counts.set(key, (counts.get(key) ?? 0) + 1);
        });
      }
      return [...counts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, count]) => {
          const path = key.split("/");
          return { path, name: path[path.length - 1], count };
        });
    },
    coverage: (_: unknown, __: unknown, c: Ctx) => {
      const rules = loadRules(c.policies);
      const sum = (f: (r: RuleDetail) => number) => rules.reduce((n, r) => n + f(r), 0);
      return {
        rules: rules.length,
        real: sum((r) => r.realCount),
        draft: sum((r) => r.draftCount),
        todo: sum((r) => r.todoCount),
        withoutDoc: rules.filter((r) => !r.hasDoc).length,
        rows: rules,
      };
    },
    runs: (_: unknown, a: { first?: number; after?: string }, c: Ctx) => {
      const all = listRuns(c.home);
      const start = a.after ? all.findIndex((r) => r.id === a.after) + 1 : 0;
      const page = all.slice(start, start + (a.first ?? 100));
      return {
        edges: page.map((node) => ({ cursor: node.id, node })),
        pageInfo: {
          hasNextPage: start + page.length < all.length,
          endCursor: page.at(-1)?.id ?? null,
        },
      };
    },
    run: (_: unknown, a: { id: string }, c: Ctx) => {
      const path = trajectoryPath(c.home, a.id);
      return path ? runDetail(path, a.id) : null;
    },
    projects: (_: unknown, a: { search?: string }) => listProjects(a.search),
    project: (_: unknown, a: { path: string }) => getProject(a.path),
    ruleStates: (_: unknown, a: { projectPath?: string }, c: Ctx) =>
      ruleStates(c.policies, a.projectPath),
    events: (
      _: unknown,
      a: { first?: number; after?: string; projectPath?: string; runId?: string },
    ) => queryEvents(a),
    incidents: (_: unknown, a: Parameters<typeof queryIncidents>[0]) => queryIncidents(a),
    incident: (_: unknown, a: { id: string }) => getIncident(a.id),
    health: (_: unknown, __: unknown, c: Ctx) => {
      const reg = loadRegistry(c.policies);
      return {
        ok: true,
        home: c.home,
        policies: c.policies,
        engine: c.engine,
        registry: {
          layout: reg.layout,
          metadataFiles: reg.metadataFiles,
          rules: reg.rules.length,
          warnings: reg.warnings,
        },
      };
    },
  },
  Mutation: {
    setProjectRuleMode: (
      _: unknown,
      a: { path: string; ruleId: string; mode?: RuleModeName | null },
      c: Ctx,
    ) => setProjectRuleMode(c.policies, a.path, a.ruleId, a.mode ?? null),
    resetProject: (_: unknown, a: { path: string }, c: Ctx) => resetProject(c.policies, a.path),
    pinProject: (_: unknown, a: { path: string; pinned: boolean }) => pinProject(a.path, a.pinned),
    addProjectRoot: (_: unknown, a: { path: string }) => addProjectRoot(a.path),
    markIncidentFalsePositive: (_: unknown, a: { id: string; value: boolean }) =>
      markFalsePositive(a.id, a.value),
    explain: (_: unknown, a: { event: unknown }, c: Ctx) =>
      explain(c.policies, { event: a.event }).catch(fail),
    runScenarios: async (_: unknown, a: { ruleId?: string; names?: string[] }, c: Ctx) => {
      if (!a.ruleId)
        throw new GraphQLError("runScenarios needs a ruleId", {
          extensions: { code: "bad-request" },
        });
      const rule = loadRules(c.policies).find((r) => r.id === a.ruleId);
      if (!rule?.dir)
        throw new GraphQLError("rule not found or has no scenario folder", {
          extensions: { code: "not-found" },
        });
      const report = await runRule(c.policies, rule.dir, rule.id).catch(fail);
      const names = a.names?.length ? new Set(a.names) : null;
      return report.scenarios.filter((s) => !names || names.has(s.name) || names.has(s.file));
    },
    reload: (_: unknown, __: unknown, c: Ctx) => {
      const reg = loadRegistry(c.policies, true);
      return {
        ok: reg.rules.length > 0,
        rules: reg.rules.length,
        layout: reg.layout,
        warnings: reg.warnings,
      };
    },
  },
  Subscription: {
    events: {
      subscribe: (_: unknown, a: { runId?: string; projectPath?: string }) => subscribe("event", a),
      resolve: (item: unknown) => item,
    },
    decisions: {
      subscribe: async function* (_: unknown, a: { projectPath?: string }) {
        for await (const rec of subscribe("decision", a)) yield rec.decision;
      },
      resolve: (d: unknown) => d,
    },
  },
  Rule: {
    cedar: (r: RuleDetail) => r.source,
    scenarios: (r: RuleDetail) =>
      r.scenarios.map((s) => ({ ...s, ...parseScenario(s.file, s.text) })),
    scenarioCounts: (r: RuleDetail) =>
      countKinds(r.scenarios.map((s) => parseScenario(s.file, s.text))),
    sections: (r: RuleDetail) => splitSections(r.mdx),
    body: (r: RuleDetail) => splitSections(r.mdx).body,
    incidents: (
      r: RuleDetail,
      a: { first?: number; after?: string; project?: string; since?: string },
    ) => queryIncidents({ ...a, ruleId: r.id }),
    incidentStats: (r: RuleDetail, a: { project?: string }) =>
      incidentStats({ ruleId: r.id, project: a.project }),
  },
  RuleSections: { body: (s: { body: string }) => s.body },
  Incident: {
    rule: (i: IncidentView, _: unknown, c: Ctx) =>
      loadRules(c.policies).find((r) => r.id === i.ruleId) ?? stubRule(i),
    project: (i: IncidentView) => (i.projectPath ? (getProject(i.projectPath) ?? null) : null),
  },
  ProjectCount: { name: (p: { path: string }) => basename(p.path) || p.path },
  Run: {
    items: (r: { id: string; items?: unknown[] }, _: unknown, c: Ctx) => {
      if (r.items) return r.items;
      const path = trajectoryPath(c.home, r.id);
      return path ? runDetail(path, r.id).items : [];
    },
  },
  Event: {
    data: (e: { data: unknown }) => e.data,
    agent: (e: { agent?: string | null }) => e.agent ?? null,
    ruleIds: (e: { ruleIds?: string[]; decision?: { policies?: { id: string }[] } }) =>
      e.ruleIds ?? e.decision?.policies?.map((p) => p.id) ?? [],
  },
};

export function createGraphQL(ctx: Ctx) {
  const typeDefs = readFileSync(join(import.meta.dir, "..", "schema.graphql"), "utf8");
  return createYoga<object, Ctx>({
    schema: createSchema<Ctx>({ typeDefs, resolvers }),
    graphqlEndpoint: "/graphql",
    graphiql: { title: "Sondera GraphQL" },
    landingPage: false,
    context: () => ctx,
    maskedErrors: false,
    logging: false,
  });
}

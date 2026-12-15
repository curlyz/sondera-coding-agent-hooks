/* eslint-disable */
import * as types from "./graphql";
import type { TypedDocumentNode as DocumentNode } from "@graphql-typed-document-node/core";

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
  "\n  query Rules {\n    rules {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n    }\n  }\n": typeof types.RulesDocument;
  "\n  query Rule($id: ID!) {\n    rule(id: $id) {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n      cedar\n      mdx\n      scenarios {\n        file\n        name\n        draft\n        todo\n        text\n      }\n    }\n  }\n": typeof types.RuleDocument;
  "\n  query Coverage {\n    coverage {\n      rules\n      real\n      draft\n      todo\n      withoutDoc\n      rows {\n        id\n        category\n        realCount\n        draftCount\n        todoCount\n        hasDoc\n        needs\n      }\n    }\n  }\n": typeof types.CoverageDocument;
  "\n  query Runs {\n    runs(first: 200) {\n      edges {\n        node {\n          id\n          agent {\n            id\n            provider\n            platform\n          }\n          startedAt\n          lastAt\n          eventCount\n          denyCount\n        }\n      }\n    }\n  }\n": typeof types.RunsDocument;
  "\n  query Run($id: ID!) {\n    run(id: $id) {\n      id\n      agent {\n        id\n        provider\n        platform\n      }\n      startedAt\n      eventCount\n      denyCount\n      items {\n        id\n        timestamp\n        category\n        type\n        data\n        decision {\n          decision\n          mode\n          policies {\n            id\n            description\n          }\n        }\n      }\n    }\n  }\n": typeof types.RunDocument;
  "\n  mutation Explain($event: EventInput!) {\n    explain(event: $event) {\n      event\n      configs {\n        dir\n        hash\n      }\n      stages {\n        id\n        label\n        output\n      }\n      decision\n      mode\n    }\n  }\n": typeof types.ExplainDocument;
  "\n  mutation RunScenarios($ruleId: ID!) {\n    runScenarios(ruleId: $ruleId) {\n      file\n      name\n      draft\n      passed\n      status\n      error\n      steps {\n        index\n        decision\n        expected\n        determining\n        failures\n      }\n    }\n  }\n": typeof types.RunScenariosDocument;
  "\n  subscription RunEvents($runId: ID) {\n    events(runId: $runId) {\n      id\n    }\n  }\n": typeof types.RunEventsDocument;
  "\n  subscription ProjectEvents($projectPath: String) {\n    events(projectPath: $projectPath) {\n      id\n    }\n  }\n": typeof types.ProjectEventsDocument;
  "\n  query Activity($projectPath: String) {\n    events(first: 80, projectPath: $projectPath) {\n      edges {\n        node {\n          id\n          timestamp\n          agent\n          type\n          category\n          data\n          projectPath\n          decision {\n            decision\n            mode\n            policies {\n              id\n              description\n            }\n          }\n        }\n      }\n    }\n  }\n": typeof types.ActivityDocument;
  "\n  query Projects($search: String) {\n    projects(search: $search) {\n      path\n      name\n      kind\n      hasSondera\n      pinned\n      lastSeen\n      runs\n      denies\n    }\n  }\n": typeof types.ProjectsDocument;
  "\n  query RuleStates($projectPath: String) {\n    ruleStates(projectPath: $projectPath) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n": typeof types.RuleStatesDocument;
  "\n  mutation SetRuleMode($path: String!, $ruleId: ID!, $mode: RuleMode) {\n    setProjectRuleMode(path: $path, ruleId: $ruleId, mode: $mode) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n": typeof types.SetRuleModeDocument;
  "\n  mutation ResetProject($path: String!) {\n    resetProject(path: $path) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n": typeof types.ResetProjectDocument;
  "\n  mutation PinProject($path: String!, $pinned: Boolean!) {\n    pinProject(path: $path, pinned: $pinned) {\n      path\n      pinned\n    }\n  }\n": typeof types.PinProjectDocument;
  "\n  query RuleIncidents($ruleId: ID!, $project: ID) {\n    incidents(ruleId: $ruleId, project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n": typeof types.RuleIncidentsDocument;
  "\n  query IncidentStats($ruleId: ID!, $project: ID) {\n    rule(id: $ruleId) {\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n": typeof types.IncidentStatsDocument;
  "\n  query RuleIncidentCounts($project: ID) {\n    rules {\n      id\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n": typeof types.RuleIncidentCountsDocument;
  "\n  query ProjectIncidents($path: String!, $project: ID!) {\n    project(path: $path) {\n      path\n      name\n      kind\n      runs\n      denies\n    }\n    incidents(project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          rule {\n            id\n            title\n          }\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n": typeof types.ProjectIncidentsDocument;
  "\n  mutation MarkFalsePositive($id: ID!, $value: Boolean!) {\n    markIncidentFalsePositive(id: $id, value: $value) {\n      id\n      falsePositive\n    }\n  }\n": typeof types.MarkFalsePositiveDocument;
};
const documents: Documents = {
  "\n  query Rules {\n    rules {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n    }\n  }\n":
    types.RulesDocument,
  "\n  query Rule($id: ID!) {\n    rule(id: $id) {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n      cedar\n      mdx\n      scenarios {\n        file\n        name\n        draft\n        todo\n        text\n      }\n    }\n  }\n":
    types.RuleDocument,
  "\n  query Coverage {\n    coverage {\n      rules\n      real\n      draft\n      todo\n      withoutDoc\n      rows {\n        id\n        category\n        realCount\n        draftCount\n        todoCount\n        hasDoc\n        needs\n      }\n    }\n  }\n":
    types.CoverageDocument,
  "\n  query Runs {\n    runs(first: 200) {\n      edges {\n        node {\n          id\n          agent {\n            id\n            provider\n            platform\n          }\n          startedAt\n          lastAt\n          eventCount\n          denyCount\n        }\n      }\n    }\n  }\n":
    types.RunsDocument,
  "\n  query Run($id: ID!) {\n    run(id: $id) {\n      id\n      agent {\n        id\n        provider\n        platform\n      }\n      startedAt\n      eventCount\n      denyCount\n      items {\n        id\n        timestamp\n        category\n        type\n        data\n        decision {\n          decision\n          mode\n          policies {\n            id\n            description\n          }\n        }\n      }\n    }\n  }\n":
    types.RunDocument,
  "\n  mutation Explain($event: EventInput!) {\n    explain(event: $event) {\n      event\n      configs {\n        dir\n        hash\n      }\n      stages {\n        id\n        label\n        output\n      }\n      decision\n      mode\n    }\n  }\n":
    types.ExplainDocument,
  "\n  mutation RunScenarios($ruleId: ID!) {\n    runScenarios(ruleId: $ruleId) {\n      file\n      name\n      draft\n      passed\n      status\n      error\n      steps {\n        index\n        decision\n        expected\n        determining\n        failures\n      }\n    }\n  }\n":
    types.RunScenariosDocument,
  "\n  subscription RunEvents($runId: ID) {\n    events(runId: $runId) {\n      id\n    }\n  }\n":
    types.RunEventsDocument,
  "\n  subscription ProjectEvents($projectPath: String) {\n    events(projectPath: $projectPath) {\n      id\n    }\n  }\n":
    types.ProjectEventsDocument,
  "\n  query Activity($projectPath: String) {\n    events(first: 80, projectPath: $projectPath) {\n      edges {\n        node {\n          id\n          timestamp\n          agent\n          type\n          category\n          data\n          projectPath\n          decision {\n            decision\n            mode\n            policies {\n              id\n              description\n            }\n          }\n        }\n      }\n    }\n  }\n":
    types.ActivityDocument,
  "\n  query Projects($search: String) {\n    projects(search: $search) {\n      path\n      name\n      kind\n      hasSondera\n      pinned\n      lastSeen\n      runs\n      denies\n    }\n  }\n":
    types.ProjectsDocument,
  "\n  query RuleStates($projectPath: String) {\n    ruleStates(projectPath: $projectPath) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n":
    types.RuleStatesDocument,
  "\n  mutation SetRuleMode($path: String!, $ruleId: ID!, $mode: RuleMode) {\n    setProjectRuleMode(path: $path, ruleId: $ruleId, mode: $mode) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n":
    types.SetRuleModeDocument,
  "\n  mutation ResetProject($path: String!) {\n    resetProject(path: $path) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n":
    types.ResetProjectDocument,
  "\n  mutation PinProject($path: String!, $pinned: Boolean!) {\n    pinProject(path: $path, pinned: $pinned) {\n      path\n      pinned\n    }\n  }\n":
    types.PinProjectDocument,
  "\n  query RuleIncidents($ruleId: ID!, $project: ID) {\n    incidents(ruleId: $ruleId, project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n":
    types.RuleIncidentsDocument,
  "\n  query IncidentStats($ruleId: ID!, $project: ID) {\n    rule(id: $ruleId) {\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n":
    types.IncidentStatsDocument,
  "\n  query RuleIncidentCounts($project: ID) {\n    rules {\n      id\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n":
    types.RuleIncidentCountsDocument,
  "\n  query ProjectIncidents($path: String!, $project: ID!) {\n    project(path: $path) {\n      path\n      name\n      kind\n      runs\n      denies\n    }\n    incidents(project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          rule {\n            id\n            title\n          }\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n":
    types.ProjectIncidentsDocument,
  "\n  mutation MarkFalsePositive($id: ID!, $value: Boolean!) {\n    markIncidentFalsePositive(id: $id, value: $value) {\n      id\n      falsePositive\n    }\n  }\n":
    types.MarkFalsePositiveDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Rules {\n    rules {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n    }\n  }\n",
): (typeof documents)["\n  query Rules {\n    rules {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Rule($id: ID!) {\n    rule(id: $id) {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n      cedar\n      mdx\n      scenarios {\n        file\n        name\n        draft\n        todo\n        text\n      }\n    }\n  }\n",
): (typeof documents)["\n  query Rule($id: ID!) {\n    rule(id: $id) {\n      id\n      title\n      description\n      effect\n      actions\n      severity\n      category\n      file\n      layout\n      hasDoc\n      needs\n      scenarioCount\n      realCount\n      draftCount\n      todoCount\n      cedar\n      mdx\n      scenarios {\n        file\n        name\n        draft\n        todo\n        text\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Coverage {\n    coverage {\n      rules\n      real\n      draft\n      todo\n      withoutDoc\n      rows {\n        id\n        category\n        realCount\n        draftCount\n        todoCount\n        hasDoc\n        needs\n      }\n    }\n  }\n",
): (typeof documents)["\n  query Coverage {\n    coverage {\n      rules\n      real\n      draft\n      todo\n      withoutDoc\n      rows {\n        id\n        category\n        realCount\n        draftCount\n        todoCount\n        hasDoc\n        needs\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Runs {\n    runs(first: 200) {\n      edges {\n        node {\n          id\n          agent {\n            id\n            provider\n            platform\n          }\n          startedAt\n          lastAt\n          eventCount\n          denyCount\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query Runs {\n    runs(first: 200) {\n      edges {\n        node {\n          id\n          agent {\n            id\n            provider\n            platform\n          }\n          startedAt\n          lastAt\n          eventCount\n          denyCount\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Run($id: ID!) {\n    run(id: $id) {\n      id\n      agent {\n        id\n        provider\n        platform\n      }\n      startedAt\n      eventCount\n      denyCount\n      items {\n        id\n        timestamp\n        category\n        type\n        data\n        decision {\n          decision\n          mode\n          policies {\n            id\n            description\n          }\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query Run($id: ID!) {\n    run(id: $id) {\n      id\n      agent {\n        id\n        provider\n        platform\n      }\n      startedAt\n      eventCount\n      denyCount\n      items {\n        id\n        timestamp\n        category\n        type\n        data\n        decision {\n          decision\n          mode\n          policies {\n            id\n            description\n          }\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation Explain($event: EventInput!) {\n    explain(event: $event) {\n      event\n      configs {\n        dir\n        hash\n      }\n      stages {\n        id\n        label\n        output\n      }\n      decision\n      mode\n    }\n  }\n",
): (typeof documents)["\n  mutation Explain($event: EventInput!) {\n    explain(event: $event) {\n      event\n      configs {\n        dir\n        hash\n      }\n      stages {\n        id\n        label\n        output\n      }\n      decision\n      mode\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation RunScenarios($ruleId: ID!) {\n    runScenarios(ruleId: $ruleId) {\n      file\n      name\n      draft\n      passed\n      status\n      error\n      steps {\n        index\n        decision\n        expected\n        determining\n        failures\n      }\n    }\n  }\n",
): (typeof documents)["\n  mutation RunScenarios($ruleId: ID!) {\n    runScenarios(ruleId: $ruleId) {\n      file\n      name\n      draft\n      passed\n      status\n      error\n      steps {\n        index\n        decision\n        expected\n        determining\n        failures\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  subscription RunEvents($runId: ID) {\n    events(runId: $runId) {\n      id\n    }\n  }\n",
): (typeof documents)["\n  subscription RunEvents($runId: ID) {\n    events(runId: $runId) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  subscription ProjectEvents($projectPath: String) {\n    events(projectPath: $projectPath) {\n      id\n    }\n  }\n",
): (typeof documents)["\n  subscription ProjectEvents($projectPath: String) {\n    events(projectPath: $projectPath) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Activity($projectPath: String) {\n    events(first: 80, projectPath: $projectPath) {\n      edges {\n        node {\n          id\n          timestamp\n          agent\n          type\n          category\n          data\n          projectPath\n          decision {\n            decision\n            mode\n            policies {\n              id\n              description\n            }\n          }\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query Activity($projectPath: String) {\n    events(first: 80, projectPath: $projectPath) {\n      edges {\n        node {\n          id\n          timestamp\n          agent\n          type\n          category\n          data\n          projectPath\n          decision {\n            decision\n            mode\n            policies {\n              id\n              description\n            }\n          }\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query Projects($search: String) {\n    projects(search: $search) {\n      path\n      name\n      kind\n      hasSondera\n      pinned\n      lastSeen\n      runs\n      denies\n    }\n  }\n",
): (typeof documents)["\n  query Projects($search: String) {\n    projects(search: $search) {\n      path\n      name\n      kind\n      hasSondera\n      pinned\n      lastSeen\n      runs\n      denies\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query RuleStates($projectPath: String) {\n    ruleStates(projectPath: $projectPath) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n",
): (typeof documents)["\n  query RuleStates($projectPath: String) {\n    ruleStates(projectPath: $projectPath) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation SetRuleMode($path: String!, $ruleId: ID!, $mode: RuleMode) {\n    setProjectRuleMode(path: $path, ruleId: $ruleId, mode: $mode) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n",
): (typeof documents)["\n  mutation SetRuleMode($path: String!, $ruleId: ID!, $mode: RuleMode) {\n    setProjectRuleMode(path: $path, ruleId: $ruleId, mode: $mode) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation ResetProject($path: String!) {\n    resetProject(path: $path) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n",
): (typeof documents)["\n  mutation ResetProject($path: String!) {\n    resetProject(path: $path) {\n      ruleId\n      mode\n      source\n      locked\n      savedIn\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation PinProject($path: String!, $pinned: Boolean!) {\n    pinProject(path: $path, pinned: $pinned) {\n      path\n      pinned\n    }\n  }\n",
): (typeof documents)["\n  mutation PinProject($path: String!, $pinned: Boolean!) {\n    pinProject(path: $path, pinned: $pinned) {\n      path\n      pinned\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query RuleIncidents($ruleId: ID!, $project: ID) {\n    incidents(ruleId: $ruleId, project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query RuleIncidents($ruleId: ID!, $project: ID) {\n    incidents(ruleId: $ruleId, project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query IncidentStats($ruleId: ID!, $project: ID) {\n    rule(id: $ruleId) {\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query IncidentStats($ruleId: ID!, $project: ID) {\n    rule(id: $ruleId) {\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query RuleIncidentCounts($project: ID) {\n    rules {\n      id\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query RuleIncidentCounts($project: ID) {\n    rules {\n      id\n      incidentStats(project: $project) {\n        total\n        perDay {\n          day\n          count\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  query ProjectIncidents($path: String!, $project: ID!) {\n    project(path: $path) {\n      path\n      name\n      kind\n      runs\n      denies\n    }\n    incidents(project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          rule {\n            id\n            title\n          }\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n",
): (typeof documents)["\n  query ProjectIncidents($path: String!, $project: ID!) {\n    project(path: $path) {\n      path\n      name\n      kind\n      runs\n      denies\n    }\n    incidents(project: $project, first: 100) {\n      totalCount\n      edges {\n        node {\n          id\n          at\n          rule {\n            id\n            title\n          }\n          ruleIds\n          decision {\n            decision\n            mode\n          }\n          mode\n          enforced\n          project {\n            path\n            name\n          }\n          cwd\n          agent\n          sessionId\n          action\n          reason\n          conversation {\n            role\n            text\n          }\n          outcome\n          falsePositive\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(
  source: "\n  mutation MarkFalsePositive($id: ID!, $value: Boolean!) {\n    markIncidentFalsePositive(id: $id, value: $value) {\n      id\n      falsePositive\n    }\n  }\n",
): (typeof documents)["\n  mutation MarkFalsePositive($id: ID!, $value: Boolean!) {\n    markIncidentFalsePositive(id: $id, value: $value) {\n      id\n      falsePositive\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> =
  TDocumentNode extends DocumentNode<infer TType, any> ? TType : never;

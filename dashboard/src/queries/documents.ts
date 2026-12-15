import { graphql } from "@/gql";

export const RulesQuery = graphql(`
  query Rules {
    rules {
      id
      title
      description
      effect
      actions
      severity
      category
      file
      layout
      hasDoc
      needs
      scenarioCount
      realCount
      draftCount
      todoCount
    }
  }
`);

export const RuleQuery = graphql(`
  query Rule($id: ID!) {
    rule(id: $id) {
      id
      title
      description
      effect
      actions
      severity
      category
      file
      layout
      hasDoc
      needs
      scenarioCount
      realCount
      draftCount
      todoCount
      cedar
      mdx
      scenarios {
        file
        name
        draft
        todo
        text
      }
    }
  }
`);

export const CoverageQuery = graphql(`
  query Coverage {
    coverage {
      rules
      real
      draft
      todo
      withoutDoc
      rows {
        id
        category
        realCount
        draftCount
        todoCount
        hasDoc
        needs
      }
    }
  }
`);

export const RunsQuery = graphql(`
  query Runs {
    runs(first: 200) {
      edges {
        node {
          id
          agent {
            id
            provider
            platform
          }
          startedAt
          lastAt
          eventCount
          denyCount
        }
      }
    }
  }
`);

export const RunQuery = graphql(`
  query Run($id: ID!) {
    run(id: $id) {
      id
      agent {
        id
        provider
        platform
      }
      startedAt
      eventCount
      denyCount
      items {
        id
        timestamp
        category
        type
        data
        decision {
          decision
          mode
          policies {
            id
            description
          }
        }
      }
    }
  }
`);

export const ExplainMutation = graphql(`
  mutation Explain($event: EventInput!) {
    explain(event: $event) {
      event
      configs {
        dir
        hash
      }
      stages {
        id
        label
        output
      }
      decision
      mode
    }
  }
`);

export const RunScenariosMutation = graphql(`
  mutation RunScenarios($ruleId: ID!) {
    runScenarios(ruleId: $ruleId) {
      file
      name
      draft
      passed
      status
      error
      steps {
        index
        decision
        expected
        determining
        failures
      }
    }
  }
`);

export const RunEventsSubscription = graphql(`
  subscription RunEvents($runId: ID) {
    events(runId: $runId) {
      id
    }
  }
`);

export const ProjectsQuery = graphql(`
  query Projects($search: String) {
    projects(search: $search) {
      path
      name
      kind
      hasSondera
      pinned
      lastSeen
      runs
      denies
    }
  }
`);

export const RuleStatesQuery = graphql(`
  query RuleStates($projectPath: String) {
    ruleStates(projectPath: $projectPath) {
      ruleId
      mode
      source
      locked
      savedIn
    }
  }
`);

export const SetRuleModeMutation = graphql(`
  mutation SetRuleMode($path: String!, $ruleId: ID!, $mode: RuleMode) {
    setProjectRuleMode(path: $path, ruleId: $ruleId, mode: $mode) {
      ruleId
      mode
      source
      locked
      savedIn
    }
  }
`);

export const ResetProjectMutation = graphql(`
  mutation ResetProject($path: String!) {
    resetProject(path: $path) {
      ruleId
      mode
      source
      locked
      savedIn
    }
  }
`);

export const PinProjectMutation = graphql(`
  mutation PinProject($path: String!, $pinned: Boolean!) {
    pinProject(path: $path, pinned: $pinned) {
      path
      pinned
    }
  }
`);

export const RuleIncidentsQuery = graphql(`
  query RuleIncidents($ruleId: ID!, $project: ID) {
    incidents(ruleId: $ruleId, project: $project, first: 100) {
      totalCount
      edges {
        node {
          id
          at
          ruleIds
          decision {
            decision
            mode
          }
          mode
          project {
            path
            name
          }
          cwd
          agent
          sessionId
          action
          reason
          conversation {
            role
            text
          }
          outcome
          falsePositive
        }
      }
    }
  }
`);

export const IncidentStatsQuery = graphql(`
  query IncidentStats($ruleId: ID!, $project: ID) {
    rule(id: $ruleId) {
      incidentStats(project: $project) {
        total
        perDay {
          day
          count
        }
      }
    }
  }
`);

export const MarkFalsePositiveMutation = graphql(`
  mutation MarkFalsePositive($id: ID!, $value: Boolean!) {
    markIncidentFalsePositive(id: $id, value: $value) {
      id
      falsePositive
    }
  }
`);

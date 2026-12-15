# What we are building with Sondera

This is the intention for our fork of Sondera. It records what the operator
asked for, in their words, and what each ask means for the engine. It is the
reference when a design question comes up; the code and the rule folders own
the details.

## The intention

> "i want sondera be used to stop the madness of premature stop by my agents."
> "the rules must be aware of [the repo's config]: let's say the repo opt in for snake case."
> "cedar verdict must support advance glob, regex matching; or, and conditions nesting; support decision model with prompt."
> "per cedar rule must come with an mdx file explaining ... the mdx will need to support rendering the cedar with examples."
> "each rule will have the cedar file, mdx file, and tests/ folder."
> "a user interface that is localhost where the UI itself is a documentation of each of the rule ... visual scenarios ... it would animate how the engine would behave. I want to build this system to be very capable."
> "our ocd rules should be ported to cedar."
> "we want it to do also how `ocr` cli work. basically auditing the codebase." (operator, 2026-12-15)
> "by default if sondera failed then it should not block." (operator, 2026-12-15)
> "sondera must support to become systemctl." (operator, 2026-12-15)
> "sondera code must be updated to have the full context of the transcript of active conversation." (operator, 2026-12-15)
> "i would use 'sdr' instead of the sondera." (operator, 2026-12-15)
> "the sondera should support graphql." (operator, 2026-12-15)

Sondera is one governance engine for how AI coding agents work in our
repositories. It has three jobs that share the same rules:

1. **Guard.** At runtime, every agent action (shell command, file read or
   write, web fetch, prompt, and the agent's attempt to stop) is judged against
   the rules before it happens. The decision is Allow, Deny or Escalate.
2. **Audit.** At rest, the same rules are run over a codebase and produce a
   ledger of findings, the way the `ocr` / `ocd` CLI reviews a repo today.
3. **Document.** Every rule explains itself, shows its Cedar, and proves its
   behaviour with scenarios that anyone can replay and watch.

One rule file, one set of scenarios, three uses. A rule is never written twice
for the guard and the audit.

## Guard: what it must do

- Decide with Cedar. Cedar stays the decision layer: pure, analyzable, and
  forbid-wins.
- Give Cedar real matching power. Cedar has only `*` wildcards, so Rust
  evaluates named glob and regex matchers and model matchers first and hands
  Cedar the results. Policies compose them with `&&`, `||`, `!` and parentheses
  to any depth.
- Support a decision model with a prompt. A rule can ask a model a yes/no
  question about an action. A model verdict can only tighten (deny or
  escalate); it never grants.
- Be aware of the repo. Rules read facts from the nearest `.sondera/` folders,
  looked up recursively from the file being touched (a monorepo package, the
  repo, then the user). A repo opts into a convention (for example
  `file_naming = snake_case`) and the same rule then applies there.
- Stop premature stops. A `Stop` that announces more work to come is blocked
  with an instruction to do the work, with a per-session cap so it cannot loop.
- Fail closed for security rules, fail open for workflow rules. A policy set
  that does not validate must never be applied.

## Conversation context: rules see the whole conversation

A rule that judges an action in isolation cannot tell whether the action serves what
the user asked, whether the agent is stopping early, or whether an instruction came
from the user or from a fetched page. Sondera therefore keeps the full transcript of
the active conversation and puts it in front of the rules.

Today the Claude adapter reads the transcript only when the agent tries to stop, from a
saved cursor to the last assistant turn. During a turn, a rule judging a tool call has
not seen the assistant's own text or reasoning from that turn, and nothing exposes the
conversation to Cedar or to model matchers. The change:

- **Sync on every event.** Each hook event, not just `Stop`, first brings the
  trajectory up to date with the transcript (user messages, assistant text, thinking,
  tool results), from the cursor forward, bounded per batch. The engine then judges the
  event with the conversation up to that moment.
- **Facts for Cedar.** The context gains an optional `conversation` record of plain facts
  computed in Rust: turn counts, the last user message, the last assistant message
  (each bounded), whether background work was started and not yet reported on, and
  whether the last assistant message announces work it has not done. Rules compare
  facts; they do not parse transcripts.
- **Surfaces for matchers.** `rule.yaml` matchers can read `conversation.last_user`,
  `conversation.last_assistant` and `conversation.recent` (a bounded window), with glob
  and regex, and model matchers receive the window in their prompt so a question like
  "does this action serve the user's last request?" is answerable. This is what
  premature-stop blocking uses.
- **Privacy and size.** The window is bounded, known secret shapes are redacted before
  any text leaves for a model provider, and model matchers stay off unless configured.
  The transcript already lives on the user's machine; the trajectory store holds what the
  engine saw, so shell and tool output stored unredacted remains a known gap.
- **Any agent.** The Claude adapter comes first. Other adapters supply the same facts from
  their own transcript or session formats, or leave the record absent.

## API: GraphQL

`sdr serve` exposes one GraphQL endpoint on loopback, behind a token, next to the gRPC
surfaces. It is the API of the dashboard, the website's live demo and any tool, so no
client reads trajectory files or shells out to the CLI. The Rust server owns the schema,
and the rule registry (`metadata.yaml`) is parsed once, in Rust, for every consumer.

```graphql
type Query {
  rules(category: [String!], effect: Effect, text: String): [Rule!]!
  rule(id: ID!): Rule
  categories: [Category!]!
  coverage: Coverage!
  runs(first: Int, after: String): RunConnection!
  run(id: ID!): Run
  health: Health!
}
type Mutation {
  explain(event: EventInput!, config: RepoConfigInput): Trace!
  runScenarios(ruleId: ID, names: [String!]): [ScenarioResult!]!
  reload: ReloadResult!        # validates the policy set first and refuses a broken one
}
type Subscription {
  events(runId: ID): Event!
  decisions: Decision!
}
```

`Rule` carries its id, title, effect, actions, severity, category path, Cedar source, MDX
body, scenarios, `needs` and the matchers it declares. `Trace` is the explain contract
(normalize, signature, matchers, label, context, cedar). The audit adds `findings` and
`auditRuns`. Pagination is cursor-based. Errors are typed problems, not strings. The
schema file is committed and the dashboard's client is generated from it.

## Incidents: every rule keeps its history

> "for each of the rule you need to keep track of the past incidents so that even the
> user can recover they can see all the past incidents of that rule and how it was
> prevented." (operator, 2026-12-15)

An incident is one time a rule decided something: it denied or escalated an action, or
(in monitor mode) would have. Each rule's page shows its full incident history, newest
first, filterable by project and date, so a person can see what was stopped, how, and
what happened next, and can recover from a false positive or a real near miss.

An incident record holds: when, the rule(s) that decided, the decision and mode, the
project and working directory, the agent and session, the action exactly as attempted
(command, path or URL, with secrets redacted), the reason text the agent was shown
(how it was prevented), a bounded excerpt of the conversation around it (what the user
had asked), and the outcome: what the agent did next (tried another way, asked, gave
up). A person can replay the stored event through the engine to see the stages, mark it
a false positive, or promote it to a scenario under the rule's `tests/`.

Records are made at decision time by the engine, in one place, in a durable ledger (one
file per rule under the Sondera home), so the dashboard, the CLI (`sdr incidents`) and
the audit read the same history, and it survives trajectory pruning. Until the engine
writes the ledger, the dashboard derives incidents from the trajectories by joining each
adjudication to its action.

## Failure behavior

Sondera failing must never block the agent. When the engine could not reach a decision
(server down, schema or policy configuration error, no disk space), a hook lets the
action proceed. A decision the engine did make, deny or ask, is always honored.
`SONDERA_FAIL_MODE=closed` restores strict blocking for an operator who wants it.
The Claude adapter has this; the other adapters still fail closed.

## Service and command name

The command is `sdr`. It manages its own service the way `systemctl` manages a unit:
`sdr service install | uninstall | start | stop | restart | enable | disable | status |
logs | reload`, with launchd on macOS and systemd user units on Linux. `reload`
validates the policy set first and refuses to apply a broken one. `status` reports
whether the engine is listening, how many policies are loaded and a config digest, and
exits 0 when active and 3 when not, like `systemctl`.

## Audit: how it works like `ocr`

The `ocd` engine spec (`skills/ocd/toolchain/SPEC.md`) is the model. Sondera's
audit keeps its shape and replaces the model-only review with the same engine
the guard uses.

- **Same rules, replayed.** Audit evaluates each file in scope as if it had
  just been written: a snapshot event carrying the path, the content, the
  derived file facts, and the repo config. Every rule written for a file write
  therefore also audits files at rest.
- **Command surface** (names follow `ocd`; `sondera audit ...`):
  `check` (the deterministic placement gate, no model), `scan` (full files),
  `review` (a diff or range), `plan` (offline: scope, applicable rules, what a
  run would do, never calls a model), `rules list` and `rules check <path>`,
  `findings`, `suppress`, `watch`, `runs`.
- **Scope law.** From a subdirectory the audit covers that subtree; `--repo`
  widens it to the whole repository.
- **Filters** compose by AND: severity, category, mode (enforce or advise),
  path class, rule id, file.
- **Incremental.** A ledger records (file hash, rule version) pairs, so only
  stale pairs are re-evaluated.
- **Fail-fast and exit codes.** The first enforce finding can abort the run.
  Exit 0 clean, 1 runtime failure, 2 usage, 3 findings.
- **Findings** carry the rule id, severity, file and line span, the matched
  fact, and the rule's remediation text. They are stored in the same store as
  the guard's trajectories, as a run by the agent `sondera-audit`, so the UI
  shows runtime denials and audit findings side by side.
- **Tiers.** Deterministic rules run always. Model rules run only on files the
  cheap rules select, under a budget, and only when asked.

## Rules: one folder each

```
.sondera/policies/cedar/<id>/
  <id>.cedar      the rule (one policy; filename equals its @id)
  <id>.mdx        explanation; renders the Cedar and its scenarios
  rule.yaml       optional: matchers, model prompts, needs
  tests/*.yaml    one scenario per file; the executable specification
```

A scenario feeds an event, optional repo config and label state, and optional
stubbed model verdicts, and states the expected decision. A rule needs at
least one deny case and one near-miss allow case. `sondera policy check`
validates the whole policy set against the schema before it runs anything, and
a set that fails validation is never reloaded.

## The ocd rules

The 1,118 `ocd` rule files (about 8,000 rule statements) are ported in three
tiers. Deterministic rules (paths, names, commands, exact text) become Cedar
plus matchers and run in both the guard and the audit. Judgment rules become
model matchers, enabled one by one. Guidance that cannot be checked (taste,
process) is kept as documentation pages and is not enforced. A classification
pass sets the tier of each rule before anything is generated.

## The localhost site

A Lit app served from loopback, behind a token, is the documentation of the
rulebook and the place to watch the engine work: a page per rule, the scenarios
with a Play button that runs the real engine and animates each stage (event,
normalize, signature scan, matchers, label, context, each policy lighting up,
verdict), a coverage view, live runs from real sessions, and audit findings.

## Principles

- One source of truth. The schema owns the Cedar context fields; the rule
  folder owns the rule; the scenarios own the expected behaviour.
- A repo's `.sondera` is untrusted input. It can add facts and tighten rules.
  It can never loosen a locked rule, disable a user rule, or set endpoints,
  keys or addresses.
- Hooks are a guardrail, not a security boundary. The audit exists partly
  because a guard can be bypassed or miss a gap.
- A passing scenario is evidence only if it ran against the real engine.

## Status

| Piece | State |
|---|---|
| File content visible to rules; runtime YARA rules | built, on branches |
| Glob, regex and model matchers; file facts | built, not yet wired |
| Repo config cascade with the trust model | built, not yet wired |
| Explain trace, scenario runner, `policy check` | built |
| Rule folders; the 109 rules migrated; documentation and scenarios | in progress |
| Lit site, explain and scenario endpoints | built, not yet seen in a browser |
| Premature-stop blocking | designed; needs conversation context |
| Conversation context for rules (transcript on every event, `conversation` facts) | designed, not built |
| Fail open when the engine fails (Claude adapter) | built, not yet installed |
| `sdr` command name | built, not yet installed |
| `sdr service` (systemctl-style) | designed, not built |
| GraphQL API in `sdr serve` | designed, not built; the dashboard's Bun server is the stopgap |
| Per-rule incident history (engine ledger, `sdr incidents`) | designed; the dashboard derives it from trajectories first |
| `metadata.yaml` registry and loader | designed, `.sondera/policies/AGENTS.md` written |
| Audit command (`sondera audit`) | designed, this document |
| Fact extractors (tree-sitter), project facts, post-edit file content | not built |
| Shell commands producing file effects (`rm` as a file delete) | not built |
| ocd port | planned, after classification |

## Known gaps we have found

- The nine file-delete rules never fire from Claude Code: the adapter turns
  `rm` into a shell command, never a file delete. Audit and the guard both
  need file effects derived from shell commands.
- Ten shell rules differ from their descriptions (documented per rule).
- The engine fails closed with a "server-side policy configuration error" on
  some inputs instead of on a bad policy. That must become a precise error.
- Credential-looking documentation is blocked by our own write rules, which
  pushes authors toward escapes that defeat scanning. Rule documentation needs
  a deliberate, path-scoped exemption.

## Where the work lives

Our fork is `curlyz/sondera-coding-agent-hooks`; upstream is
`sondera-ai/sondera-coding-agent-hooks`. Engine changes that suit upstream
(file content in the Cedar context, runtime signature rules) are kept small and
separate so they can become pull requests. The rule folders, the site and the
audit stay in the fork.

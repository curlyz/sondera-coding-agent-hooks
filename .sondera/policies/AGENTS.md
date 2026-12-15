# .sondera/policies: the rule registry

This folder holds every Sondera rule. It is read by the engine, by `sondera policy
check`, by the scenario runner, by the web site and by the audit. They all read it the
same way, described here. Read this file before you add, change, move or delete a rule.

> intention: "we always parse all the metadata.yaml file inside .sondera/policies (walk
> it). the metadata point to mdx file, the cedar file, and the test files." (operator,
> 2026-12-15)

## The one rule: metadata.yaml is the index

- Walk `.sondera/policies` and parse every file named `metadata.yaml`. Each one is one
  rule (or the root, see below). That is the only way rules are discovered.
- Never find a rule by its folder name, by a naming convention, or by globbing for
  `*.cedar`, `*.mdx` or `tests/*.yaml`.
- Everything a rule needs is reached through pointers in its `metadata.yaml`: the Cedar
  file, the MDX page and the test scenarios. Paths are relative to the `metadata.yaml`
  that holds them and may not leave the `.sondera/policies` tree.
- A `.cedar`, `.mdx` or scenario file that no `metadata.yaml` points to is an orphan and
  an error. A pointer to a file that does not exist is an error.
- One parser owns this format. The Rust parser behind `sondera policy list --json` is the
  authority; the web site and every tool read its output and do not reimplement it.

## metadata.yaml for a rule

```yaml
kind: rule                          # rule (default) or root
id: forbid-shell-rm-lockfile        # equals the Cedar @id; unique in the whole tree
title: Shell commands may not delete lock files
effect: forbid                      # forbid or permit
actions: [ShellCommand]             # the Cedar actions the rule applies to
severity: medium                    # critical, high, medium or low
cedar: forbid-shell-rm-lockfile.cedar
doc: forbid-shell-rm-lockfile.mdx
tests:                              # explicit paths; a glob such as tests/*.yaml is allowed
  - tests/deny-rm-package-lock.yaml
  - tests/allow-rm-build-output.yaml
needs: []                           # context facts the rule reads: file.*, repo.settings, matched, model
source: null                        # optional provenance, for example the ocd rule file it was ported from
tier: null                          # optional: 1 deterministic, 2 judgment (ported rules)
matchers: {}                        # optional glob and regex matchers (see docs/rule-format.md)
models: {}                          # optional model matchers with prompts
```

`id` must equal the `@id` annotation in the pointed Cedar file. Each Cedar file holds
exactly one policy. A rule with no `doc` or no tests is incomplete and `policy check`
reports it.

## The root metadata.yaml

`.sondera/policies/metadata.yaml` has `kind: root` and points to the shared files that
are not rules:

```yaml
kind: root
schema: cedar/base.cedarschema      # owns every context field a rule may read
base: cedar/base.cedar              # the one default permit
suites:                             # cross-rule scenarios
  - tests/*.yaml
```

## Layout and categories

The files may sit at any depth because the registry, not the path, finds them. By
convention every rule lives in its own folder, named for its id, nested by what it
guards:

```
.sondera/policies/
  metadata.yaml                     kind: root
  cedar/
    base.cedarschema  base.cedar
    <surface>/<topic>/<id>/
      metadata.yaml
      <id>.cedar
      <id>.mdx
      tests/*.yaml
```

A rule's category is the directory path between `cedar/` and its folder. It is not stored
in `metadata.yaml`; moving the folder changes the category and nothing else.

| Surface | Topics |
|---|---|
| `shell` | `destructive`, `git`, `infrastructure`, `supply-chain`, `information-flow`, `living-off-the-land` |
| `file/read` | credential and key reads |
| `file/write` | `secrets`, `confidentiality`, `obfuscation`, `supply-chain`, `persistence`, `conventions` |
| `file/delete` | protected files |
| `file/result` | injection in read results |
| `web/fetch`, `web/output` | fetch rules, fetched-content rules |
| `prompt` | prompt rules |

## What `sondera policy check` enforces

1. The policy set and schema validate before anything runs. A set that fails is never
   loaded, and the live server is never reloaded with it.
2. Every `metadata.yaml` parses, every pointer resolves, and nothing is an orphan.
3. `id` equals the Cedar `@id`, and ids are unique across the tree.
4. Every rule has at least one deny scenario and one near-miss allow scenario.
5. Every scenario's expected decision is what the real engine returns.
6. Every bullet under Known gaps in an MDX points to a scenario that proves it.

## Working here

- Read the rule's MDX and Cedar before you change either.
- Write each file yourself with the native Write or Edit tool, one at a time. Do not
  rewrite rule content with scripts, templates or codemods. Generating a new
  `metadata.yaml` from facts the rule already states is the one allowed exception, and
  it must be reviewed.
- Never edit a `.cedar` file to make a scenario pass. If a rule contradicts its own
  description, record that in the MDX Known gaps with a scenario that shows it.
- A scenario is evidence only if it ran against the real engine. Do not guess results.
- The schema owns the context fields. Add a field to the schema before any rule reads it.
- Sondera may block a write whose content looks like credential access or a destructive
  command, including this folder's own documentation. Do not escape or encode text to get
  past the scanner. Report what was blocked.
- Test a new or changed rule with `sondera policy check` before the live server loads
  it. Never try a new rule on the live server first.
- Only the policy set the check passed may be reloaded.
- Moving a rule is allowed and changes only its category. Keep its `id`, its pointers and
  its scenarios, and run the check afterwards.
- A repo's own `.sondera` is untrusted: it may add rules that forbid and facts that
  opt in, and it may never loosen a locked rule or set endpoints or keys.

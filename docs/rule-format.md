# Rule folder format

Each Sondera rule is a folder under `.sondera/policies/cedar/`. The folder name, the
`.cedar` file name and the policy's `@id` are the same string.

```text
.sondera/policies/
  cedar/
    base.cedarschema            schema, not a rule
    base.cedar                  default permit, not a rule
    forbid-shell-rm-lockfile/
      forbid-shell-rm-lockfile.cedar   exactly one policy
      forbid-shell-rm-lockfile.mdx     explanation (frontmatter + sections)
      tests/
        deny-rm-package-lock.yaml      one scenario per file
        allow-read-lockfile.yaml
      rule.yaml                        optional: metadata, matchers, models
  tests/                        optional cross-rule scenario suite
```

The Rust loader walks subdirectories and reads only `*.cedar`, so folders load unchanged.

## The `.cedar` file

One `forbid` (or `permit`) per file, with `@id("<folder>")` and `@description(...)`.
Policy text is not changed by the layout.

## The `.mdx` file

Frontmatter: `id` (must equal the folder name), `title`, `effect`, `actions`, optional
`severity`, and `draft: true` while it is still a scaffold. Sections: What it blocks, Why,
How it decides, Scenarios, Known gaps. Two tags are rendered by the docs site:

- `<Cedar/>` renders the sibling `.cedar` file.
- `<Scenarios/>` renders the files in `tests/`.

## Scenarios (`tests/*.yaml`, one per file)

```yaml
name: denies rm of package-lock.json     # required
draft: true                              # optional: generated or unreviewed
todo: what a human must supply           # optional note, used by stubs
config: { settings: ["key=value"] }      # optional
state: { label: Confidential }           # optional
models: { some-model-id: yes }           # optional: yes | no | unknown
event:
  tool: Bash                             # Bash | Read | Write | Edit | WebFetch | Prompt
  input: { command: rm package-lock.json }
  cwd: /tmp/demo                         # optional
expect:
  decision: Deny                         # Allow | Deny | Escalate
  policies: [forbid-shell-rm-lockfile]   # optional
  matched: [forbid-shell-rm-lockfile]    # optional
```

For a sequence, replace `event`/`expect` with `steps: [{event, expect}, ...]`.

Tool inputs follow Claude Code shapes: Bash `{command}`, Read `{file_path}`, Write
`{file_path, content}`, Edit `{file_path, old_string, new_string}`, WebFetch `{url}`,
Prompt `{prompt}`.

Every rule needs at least one Deny and one Allow scenario. Draft scenarios count but are
reported separately. Rules whose decision depends on signatures, labels or parse output get
`todo-deny.yaml` and `todo-allow.yaml` stubs (both `draft: true`) until a human writes real ones.

## `rule.yaml` (optional)

Metadata such as `severity`, `source`, `needs: []`, plus matchers and models whose schema is
owned by the engine. The checker only requires valid YAML with those keys typed as above.

## Exemplar

`.sondera/policies/cedar/forbid-shell-rm-lockfile/` is the hand-written reference: a full
`.mdx` and four real scenarios (two deny, two allow).

## Tooling

```bash
cd tools/rules && bun install
bun run tools/rules/cli.ts migrate   # flat .cedar files -> folders, scaffold mdx and draft tests; idempotent
bun run tools/rules/cli.ts check     # validates layout and scenarios; exit 1 on violations
bun run tools/rules/verify-identical.ts main   # policy text unchanged vs a revision
```

`check` also compares the recursive `.cedar` count with `tools/rules/baseline.json`
(110: 109 rules plus `base.cedar`, recorded by the first `migrate`). Update the baseline when
rules are added or removed on purpose.

`migrate` never overwrites an existing `.mdx` or a `tests/` folder that already has YAML.

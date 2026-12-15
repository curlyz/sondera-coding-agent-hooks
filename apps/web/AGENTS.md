# apps/web

Localhost web UI for Sondera: live documentation of every Cedar rule, a coverage table, and an animated player for how the engine evaluates a scenario.

- Stack: Lit web components, Vite, TypeScript, `yaml`; Bun server (`server.ts`) bound to 127.0.0.1, token-gated.
- Env: `SONDERA_HOME` (default `~/.sondera`, trajectories), `SONDERA_POLICIES_DIR` (default `$SONDERA_HOME/policies`; holds `cedar/<id>/<id>.cedar|.mdx|tests/*.yaml`; its parent is passed as `--config-dir`), `SONDERA_BIN` (sondera binary; falls back to `~/.sondera/bin/sondera`), `SONDERA_WEB_TOKEN`, `PORT` (7878).
- Run: `bun run build`, then `bun server.ts`, and open the printed URL (it carries the token). Development: `bun server.ts` plus `bun run dev` (Vite proxies `/api`; open the Vite URL with `?token=`).
- Engine routes (`server/engine.ts`): `POST /api/explain {event | scenario[, step]}` runs `sondera policy explain --event -` and returns the Trace; `POST /api/rules/:id/run` runs `sondera policy check --dir <rule folder> --json` (bounded to that rule; `--dir` replaces the default whole-corpus scan) and returns per-scenario pass/fail. Argument arrays only, rule ids validated against the loaded list, JSON content type and origin check, 10s timeout, 4 MiB output cap, at most 2 runs at once (429 when busy). No binary gives a 503 `engine-unavailable` JSON error; the client then shows sample traces with a visible note.
- Pages: `#/rules` (search id, description, action; real/draft badges), `#/rules/<id>` (Play, Run all with expected-vs-actual diff), `#/coverage` (sortable; "no real scenarios" filter; `needs` from `rule.yaml` or mdx frontmatter), `#/play` (pipeline player; space plays or pauses, arrows step, honors reduced motion).
- Scenario classes: real = not `draft: true`; draft = `draft: true`; to-do = carries a `todo:` note.
- Deviation: Lit instead of the usual Next.js stack, because this is a local developer tool, not a product site.

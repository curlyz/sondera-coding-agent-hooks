# apps/web

Localhost web UI for Sondera: live documentation of every Cedar rule and an animated player for how the engine evaluates a scenario.

- Stack: Lit web components, Vite, TypeScript, `yaml`; Bun server (`server.ts`) bound to 127.0.0.1, read-only, token-gated.
- Data: `SONDERA_HOME` (default `~/.sondera`): `trajectories/*.jsonl`, `policies/cedar/**` (flat or folder-per-rule with `<id>.mdx` and `tests/*.yaml`).
- Run: `bun run build`, then `bun server.ts`, and open the printed URL (it carries the token). Development: `bun server.ts` plus `bun run dev` (Vite proxies `/api`; open the Vite URL with `?token=`). `PORT` overrides 7878.
- Player: calls `POST /api/explain`; falls back to `samples/*.json` when the endpoint is absent (`src/api.ts`).
- Deviation: Lit instead of the usual Next.js stack, because this is a local developer tool, not a product site.

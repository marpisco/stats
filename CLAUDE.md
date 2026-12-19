AGENTS.md is a symlink to this file. Edit CLAUDE.md only.

# stats

Cloudflare Worker that serves WakaTime coding stats as JSON at `api.marcopisco.com/wakatime`. An hourly Cron Trigger
refreshes one JSON document in Workers KV (binding `STATS`, key `wakatime`); requests are answered from KV and cached at the edge.

## Commands
- `bun install --frozen-lockfile`
- `bun run typecheck` (tsc)
- `bun test`
- `bun run dev` (wrangler dev; needs `.dev.vars`, copy from `.dev.vars.example`)
- `bun run types` regenerates `worker-configuration.d.ts`

## Layout
- `src/index.ts`: Worker entry (`fetch`, `scheduled`).
- `src/api.ts`: HTTP handling, CORS, cache headers.
- `src/wakatime.ts`: WakaTime fetch, trimming and KV refresh.
- `tests/`: bun tests with fixtures. `wrangler.jsonc`: routes, vars, KV, cron, cache.

## Rules
- Secrets (`WAKATIME_TOKEN`, a personal OAuth token; plugin API keys are refused by WakaTime) live only as Worker secrets and in the git-ignored `.dev.vars`. Never print or commit them.
- CORS echoes `Origin` only when it exactly matches `ALLOWED_ORIGINS`; never `*`.
- Keep the caching rules in README (200 cached, 503/405 `no-store`). If a refresh fails, KV keeps the previous value.
- Conventional Commits. Run typecheck and tests before pushing. Do not add deploy workflows: Cloudflare Workers Builds deploys `main`.

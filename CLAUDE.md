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
- `tests/`: bun tests with fixtures. `wrangler.jsonc`: generic template at the top level (workers.dev, auto-provisioned KV); the live instance is `env.production` (repeat every non-inherited key there).

## Rules
- Secrets (`WAKATIME_TOKEN`, a personal OAuth token; plugin API keys are refused by WakaTime) live only as Worker secrets and in the git-ignored `.dev.vars`. Never print or commit them.
- Previews: `<branch>-stats.nvld.workers.dev/wakatime`. Workers Builds builds every pushed branch and comments the link on
  the pull request. Its preview commands, kept in the Cloudflare settings, skip forks and Dependabot, and
  `SKIP_DEPENDENCY_INSTALL=1` there stops their code from running first: keep both, since builds hold a token that can
  change production. Published with
  `bun run seed:preview && bunx wrangler preview --env production`. Test data only: KV `stats-preview`, which
  `scripts/seed-preview.ts` overwrites with the test fixtures, redated, on every build (previews run no cron;
  `--local`, `--dry-run`). A secret would be set with `wrangler preview base-config secret put <NAME> --env production`. A new binding
  must be added to `previews` too.
- CORS echoes `Origin` only when it exactly matches `ALLOWED_ORIGINS`; when that is empty or unset the answer is `*` (the data is public).
- Keep the caching rules in README (200 cached, 503/405 `no-store`). If a refresh fails, KV keeps the previous value.
- Conventional Commits. Run typecheck and tests before pushing. Do not add deploy workflows: Cloudflare Workers Builds deploys `main` with `wrangler deploy --env production`.

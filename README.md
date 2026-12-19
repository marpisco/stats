![stats](.github/banner.svg)

A small Cloudflare Worker that serves your WakaTime coding stats as JSON, refreshed hourly into KV and cached at the edge.

[![CI](https://github.com/marpisco/stats/actions/workflows/ci.yml/badge.svg)](https://github.com/marpisco/stats/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/github/license/marpisco/stats)](LICENSE)
[![Live API](https://img.shields.io/website?url=https%3A%2F%2Fapi.marcopisco.com%2Fwakatime&label=live%20API)](https://api.marcopisco.com/wakatime)<br>
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/marpisco/stats)

The Deploy to Cloudflare button works once this repository is public.

Example: https://api.marcopisco.com/wakatime

An hourly Cron Trigger pulls the last 7 days and all time from WakaTime, trims them to the top 8 languages each and
stores one JSON document in Workers KV (binding `STATS`, key `wakatime`). If either range fails, KV keeps the previous value.

## What it returns

`GET /wakatime` returns the JSON (`updatedAt`, `lastWeek`, `allTime`). `HEAD` and `OPTIONS` work; other methods get 405,
other paths 404. Before the first cron run it answers 503 `{"error":"not ready"}`.

CORS: the `Origin` header is echoed only if it exactly matches an entry of the `ALLOWED_ORIGINS` variable
(comma-separated). Otherwise there is no `Access-Control-Allow-Origin` header. It is never `*`. Responses carry `Vary: Origin`.

Caching:

- 200: `public, max-age=300, s-maxage=3600, stale-while-revalidate=3600`.
- Workers Cache (`cache.enabled`) answers repeats before the Worker runs, so a hit costs no KV read and no CPU.
- 503 and 405: `no-store`. 404: `public, max-age=3600`.
- Nothing to purge: entries expire within the hour.

## Deploy your own

1. `bun install`
2. Create a KV namespace (`bunx wrangler kv namespace create STATS`) and put its id in `kv_namespaces` in `wrangler.jsonc`.
3. Set `vars.ALLOWED_ORIGINS` in `wrangler.jsonc` to the sites that may read the API, for example `https://example.com,https://www.example.com`. It is a plain variable, not a secret.
4. Change `routes` to your hostname and zone, for example `{ "pattern": "api.example.com/*", "zone_name": "example.com" }`.
5. Get your personal OAuth token at https://wakatime.com/oauth (it looks like `waka_tok_...`; scope `read_stats` is enough). WakaTime refuses plugin API keys for API use. Then `bunx wrangler secret put WAKATIME_TOKEN` (you type the token; it is never stored in this repo). The older secret name `WAKATIME_API_KEY` is still read as a fallback when `WAKATIME_TOKEN` is not set; it must hold a personal OAuth token too, not a plugin API key.
6. `bunx wrangler deploy`

Local development: copy `.dev.vars.example` to `.dev.vars`, then `bun run dev`. Tests: `bun test`, `bun run typecheck`.

No secrets in this repo: `.dev.vars` is git-ignored and `.dev.vars.example` holds a placeholder only.

## Sharing a hostname

The route is limited to the `/wakatime` path (`hostname/wakatime*`), so other Workers can serve other paths on the
same hostname, for example `api.example.com/other/*`. Paths with no Worker behind them show a Cloudflare error.

## Security
See [SECURITY.md](SECURITY.md).

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence
GNU GPL v3, see [LICENSE](LICENSE).

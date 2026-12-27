<picture><source media="(max-width: 767px)" srcset=".github/banner-narrow.svg"><img src=".github/banner.svg" alt="stats banner" width="100%"></picture>

A small Cloudflare Worker that serves your WakaTime coding stats as JSON, refreshed hourly into KV and cached at the edge.

[![CI](https://github.com/marpisco/stats/actions/workflows/ci.yml/badge.svg)](https://github.com/marpisco/stats/actions/workflows/ci.yml)
[![License: GPL-3.0](https://img.shields.io/github/license/marpisco/stats)](LICENSE)
[![Live API](https://img.shields.io/website?url=https%3A%2F%2Fapi.marcopisco.com%2Fwakatime&label=live%20API)](https://api.marcopisco.com/wakatime)<br>
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/marpisco/stats)

An hourly Cron Trigger pulls the last 7 days and all time from WakaTime, trims them to the top 8 languages each and
stores one JSON document in Workers KV (binding `STATS`, key `wakatime`). If either range fails, KV keeps the previous value.

## What it returns

`GET /wakatime` returns the JSON (`updatedAt`, `lastWeek`, `allTime`). `HEAD` and `OPTIONS` work; other methods get 405,
other paths 404. Before the first cron run it answers 503 `{"error":"not ready"}`.

CORS: when `ALLOWED_ORIGINS` (comma-separated) is set, the `Origin` header is echoed only if it exactly matches an entry,
otherwise there is no `Access-Control-Allow-Origin` header. When it is empty or unset, the answer is
`Access-Control-Allow-Origin: *`, since the data is public anyway. Responses carry `Vary: Origin`.

Caching:

- 200: `public, max-age=300, s-maxage=3600, stale-while-revalidate=3600`.
- Workers Cache (`cache.enabled`) answers repeats before the Worker runs, so a hit costs no KV read and no CPU.
- 503 and 405: `no-store`. 404: `public, max-age=3600`.
- Nothing to purge: entries expire within the hour.

## Make it yours

1. **Deploy.** Press the Deploy to Cloudflare button above. The default `wrangler.jsonc` is a generic template: no
   routes, so it runs on `*.workers.dev`, and a KV namespace that Cloudflare creates for you on the first deploy.
   Manually: `bun install`, then `bunx wrangler deploy`.
2. **Secret.** Create your personal OAuth token at https://wakatime.com/oauth (it looks like `waka_tok_...`; scope
   `read_stats` is enough). WakaTime refuses plugin API keys for API use. Then `bunx wrangler secret put WAKATIME_TOKEN`
   (you type the token; it is never stored in this repo). The older name `WAKATIME_API_KEY` is still read as a fallback
   when `WAKATIME_TOKEN` is not set, and must also hold a personal OAuth token.
3. **Your own domain (optional).** Add a `routes` entry to `wrangler.jsonc`, for example
   `{ "pattern": "api.example.com/wakatime*", "zone_name": "example.com" }`, and set `workers_dev` to `false`.
   Keeping the route to the `/wakatime` path lets other Workers serve other paths on the same hostname.
4. **Allowed origins (optional).** Set `vars.ALLOWED_ORIGINS` to the sites that may read the API, for example
   `https://example.com,https://www.example.com`. Leave it empty to allow any site. It is a plain variable, not a secret.

The repository owner's own deployment lives in the `production` environment of `wrangler.jsonc`
(`wrangler deploy --env production`). You can delete that block in a fork, or reuse it for your own values: every
setting that environments do not inherit (`vars`, `kv_namespaces`, routes) is repeated there.

Local development: copy `.dev.vars.example` to `.dev.vars`, then `bun run dev`. Tests: `bun test`, `bun run typecheck`.

No secrets in this repo: `.dev.vars` is git-ignored and `.dev.vars.example` lists names and comments only.
## Security
See [SECURITY.md](SECURITY.md).

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence
GNU GPL v3, see [LICENSE](LICENSE).

<!-- preview check, do not merge -->

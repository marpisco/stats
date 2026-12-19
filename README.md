# stats

Small Cloudflare Worker that serves Marco's WakaTime stats at `https://api.marcopisco.com/wakatime`.

An hourly Cron Trigger pulls the last 7 days and all time from WakaTime, trims them to the top 8 languages each and
stores one JSON document in Workers KV (binding `STATS`, key `wakatime`). If either range fails, KV keeps the previous value.

## Endpoint

`GET /wakatime` returns the JSON (`updatedAt`, `lastWeek`, `allTime`). `HEAD` and `OPTIONS` work; other methods get 405,
other paths 404. Before the first cron run it answers 503 `{"error":"not ready"}`.
CORS allows `https://marcopisco.com` and `https://www.marcopisco.com` only.

## Caching

- 200: `public, max-age=300, s-maxage=3600, stale-while-revalidate=3600`, with `Vary: Origin`.
- Workers Cache (`cache.enabled`) answers repeats before the Worker runs, so a hit costs no KV read and no CPU.
- 503 and 405: `no-store`. 404: `public, max-age=3600`.
- Nothing to purge: entries expire within the hour.

## Setup

```
bun install
bunx wrangler secret put WAKATIME_API_KEY   # you type the key; it is never stored in this repo
bun run dev                                 # local: copy .dev.vars.example to .dev.vars first
bun test
```

No secrets in this repo: `.dev.vars` is git-ignored and `.dev.vars.example` holds placeholders only.

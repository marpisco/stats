import { expect, test } from "bun:test";

const read = (p: string): Promise<string> => Bun.file(new URL(`../${p}`, import.meta.url)).text();
const config = JSON.parse(await read("wrangler.jsonc"));

test("worker identity and compatibility date", () => {
  expect(config.name).toBe("stats");
  expect(config.main).toBe("src/index.ts");
  expect(config.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(config.compatibility_date >= "2026-12-19").toBe(true);
});

test("top level is a generic template: workers.dev, no routes, no resource ids, no allowed origins", () => {
  expect(config.workers_dev).toBe(true);
  expect(config.routes).toBeUndefined();
  expect(config.kv_namespaces).toEqual([{ binding: "STATS" }]);
  expect(config.vars).toEqual({ ALLOWED_ORIGINS: "" });
});

test("template has workers cache, hourly cron and a small cpu limit", () => {
  expect(config.cache.enabled).toBe(true);
  expect(config.triggers.crons).toEqual(["0 * * * *"]);
  expect(typeof config.limits.cpu_ms).toBe("number");
  expect(config.limits.cpu_ms).toBeLessThanOrEqual(100);
});

const production = config.env.production;

test("production keeps the Worker name, zone route and no workers.dev", () => {
  expect(production.name).toBe("stats");
  expect(production.routes).toEqual([
    { pattern: "api.marcopisco.com/wakatime*", zone_name: "marcopisco.com" },
    { pattern: "stats-preview.marcopisco.com", custom_domain: true, enabled: false, previews_enabled: true },
  ]);
  expect(production.workers_dev).toBe(false);
});

test("production repeats every non-inherited setting with the live values", () => {
  expect(production.kv_namespaces).toEqual([{ binding: "STATS", id: "395ef8db3bd747869f1a8a6786238f14" }]);
  expect(production.vars.ALLOWED_ORIGINS).toBe("https://marcopisco.com,https://www.marcopisco.com");
  expect(production.cache.enabled).toBe(true);
  expect(production.triggers.crons).toEqual(["0 * * * *"]);
  expect(production.limits).toEqual(config.limits);
  expect(production.observability).toEqual(config.observability);
});

test("previews bind the same names as production, on a test KV namespace and with no origins", () => {
  const previews = production.previews;
  const names = (list: { binding: string }[]) => list.map((b) => b.binding).sort();
  expect(names(previews.kv_namespaces)).toEqual(names(production.kv_namespaces));
  expect(Object.keys(previews.vars).sort()).toEqual(Object.keys(production.vars).sort());
  expect(previews.kv_namespaces).toEqual([{ binding: "STATS", id: "1a417c7803394f70b6508d60040964fe" }]);
  expect(previews.vars).toEqual({ ALLOWED_ORIGINS: "" });
  expect(previews.limits).toEqual(config.limits);
  expect(JSON.stringify(previews)).not.toMatch(/395ef8db3bd747869f1a8a6786238f14|marcopisco\.com/);
});

test("no secrets in vars or file text", async () => {
  for (const key of [...Object.keys(config.vars ?? {}), ...Object.keys(production.vars ?? {})]) expect(key).not.toMatch(/key|secret|token|password/i);
  expect(await read("wrangler.jsonc")).not.toContain("WAKATIME");
});

test("dev vars example and gitignore", async () => {
  const example = await read(".dev.vars.example");
  expect(example).toContain("WAKATIME_TOKEN=waka_tok_your_personal_oauth_token");
  expect(example).toContain("WAKATIME_API_KEY");
  expect(example).not.toMatch(/^WAKATIME_API_KEY=/m);
  const lines = (await read(".gitignore")).split(/\r?\n/);
  expect(lines).toContain(".dev.vars");
  expect(lines).toContain("node_modules");
});

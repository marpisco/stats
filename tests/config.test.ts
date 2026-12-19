import { expect, test } from "bun:test";

const read = (p: string): Promise<string> => Bun.file(new URL(`../${p}`, import.meta.url)).text();
const config = JSON.parse(await read("wrangler.jsonc"));

test("worker identity and compatibility date", () => {
  expect(config.name).toBe("stats");
  expect(config.main).toBe("src/index.ts");
  expect(config.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(config.compatibility_date >= "2026-12-19").toBe(true);
});

test("zone route on the hostname, no workers.dev", () => {
  expect(config.routes).toEqual([{ pattern: "api.marcopisco.com/wakatime*", zone_name: "marcopisco.com" }]);
  expect(config.workers_dev).toBe(false);
});

test("workers cache and hourly cron", () => {
  expect(config.cache.enabled).toBe(true);
  expect(config.triggers.crons).toEqual(["0 * * * *"]);
});

test("cpu limit is set and small", () => {
  expect(typeof config.limits.cpu_ms).toBe("number");
  expect(config.limits.cpu_ms).toBeLessThanOrEqual(100);
});

test("exactly one KV binding named STATS", () => {
  expect(config.kv_namespaces).toHaveLength(1);
  expect(config.kv_namespaces[0].binding).toBe("STATS");
});

test("allowed origins are a plain variable", () => {
  expect(config.vars.ALLOWED_ORIGINS).toBe("https://marcopisco.com,https://www.marcopisco.com");
});

test("no secrets in vars or file text", async () => {
  for (const key of Object.keys(config.vars ?? {})) expect(key).not.toMatch(/key|secret|token|password/i);
  expect(await read("wrangler.jsonc")).not.toContain("WAKATIME");
});

test("dev vars example and gitignore", async () => {
  expect(await read(".dev.vars.example")).toBe("WAKATIME_TOKEN=waka_tok_your_personal_oauth_token\n");
  const lines = (await read(".gitignore")).split(/\r?\n/);
  expect(lines).toContain(".dev.vars");
  expect(lines).toContain("node_modules");
});

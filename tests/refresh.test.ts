import { describe, expect, test } from "bun:test";
import { KV_KEY, WAKATIME_API, fetchRange, refresh } from "../src/wakatime";
import weekFixture from "./fixtures/wakatime-last-7-days.json";
import allFixture from "./fixtures/wakatime-all-time.json";

const KEY = "test-key";
const NOW = new Date("2026-12-19T10:00:00.123Z");

function fakeKv(initial?: string) {
  const store = new Map<string, string>();
  if (initial) store.set("wakatime", initial);
  const calls = { get: 0, put: [] as [string, string][] };
  const kv = {
    async get(k: string) {
      calls.get++;
      return store.get(k) ?? null;
    },
    async put(k: string, v: string) {
      calls.put.push([k, v]);
      store.set(k, v);
    },
  } as unknown as KVNamespace;
  return { kv, store, calls };
}

type Responder = (url: string, init?: RequestInit) => Response | Promise<Response>;

function fakeFetch(responder: Responder) {
  const requests: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    return responder(url, init);
  }) as typeof fetch;
  return { impl, requests };
}

const okResponder: Responder = (url) =>
  Response.json(url.endsWith("/last_7_days") ? weekFixture : allFixture);

describe("fetchRange", () => {
  test("requests the stats URL with Basic auth of the base64 key", async () => {
    const f = fakeFetch(okResponder);
    await fetchRange("last_7_days", KEY, f.impl);
    expect(f.requests).toHaveLength(1);
    expect(f.requests[0].url).toBe(`${WAKATIME_API}/last_7_days`);
    expect(f.requests[0].url).toBe("https://wakatime.com/api/v1/users/current/stats/last_7_days");
    const headers = new Headers(f.requests[0].init?.headers);
    expect(headers.get("Authorization")).toBe("Basic " + btoa(KEY));
    expect(f.requests[0].init?.method ?? "GET").toBe("GET");
  });
});

describe("refresh", () => {
  test("writes the C5 JSON to KV key wakatime", async () => {
    const { kv, calls } = fakeKv();
    const f = fakeFetch(okResponder);
    await refresh({ STATS: kv, WAKATIME_API_KEY: KEY }, f.impl, NOW);
    expect(calls.put).toHaveLength(1);
    expect(calls.put[0][0]).toBe(KV_KEY);
    expect(KV_KEY).toBe("wakatime");
    const body = JSON.parse(calls.put[0][1]);
    expect(body.updatedAt).toBe("2026-12-19T10:00:00Z");
    expect(body.lastWeek.languages.length).toBeLessThanOrEqual(8);
    expect(body.allTime.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("fetches both ranges", async () => {
    const { kv } = fakeKv();
    const f = fakeFetch(okResponder);
    await refresh({ STATS: kv, WAKATIME_API_KEY: KEY }, f.impl, NOW);
    const urls = f.requests.map((r) => r.url);
    expect(urls.some((u) => u.endsWith("/last_7_days"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/all_time"))).toBe(true);
  });

  test("does not read the old value first", async () => {
    const { kv, calls } = fakeKv();
    await refresh({ STATS: kv, WAKATIME_API_KEY: KEY }, fakeFetch(okResponder).impl, NOW);
    expect(calls.get).toBe(0);
    expect(calls.put).toHaveLength(1);
  });

  const failures: [string, Responder][] = [
    ["401", (u) => (u.endsWith("/all_time") ? new Response("no", { status: 401 }) : okResponder(u))],
    ["202", (u) => (u.endsWith("/all_time") ? Response.json({ data: { status: "pending_update" } }, { status: 202 }) : okResponder(u))],
    ["500", (u) => (u.endsWith("/last_7_days") ? new Response("x", { status: 500 }) : okResponder(u))],
    ["200 with {}", (u) => (u.endsWith("/all_time") ? Response.json({}) : okResponder(u))],
    ["200 with invalid JSON", (u) => (u.endsWith("/all_time") ? new Response("<html>", { status: 200 }) : okResponder(u))],
    ["network error on the second request", (u) => {
      if (u.endsWith("/all_time")) throw new Error("network down");
      return okResponder(u);
    }],
  ];

  test.each(failures)("leaves KV untouched and throws on %s", async (_label, responder) => {
    const { kv, calls, store } = fakeKv('{"previous":true}');
    await expect(
      refresh({ STATS: kv, WAKATIME_API_KEY: KEY }, fakeFetch(responder).impl, NOW),
    ).rejects.toThrow();
    expect(calls.put).toHaveLength(0);
    expect(store.get("wakatime")).toBe('{"previous":true}');
  });

  test("errors never contain the API key", async () => {
    const { kv } = fakeKv();
    const f = fakeFetch(() => new Response("denied", { status: 401 }));
    let message = "";
    try {
      await refresh({ STATS: kv, WAKATIME_API_KEY: KEY }, f.impl, NOW);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain(KEY);
    expect(message).not.toContain(btoa(KEY));
  });
});

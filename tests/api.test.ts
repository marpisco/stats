import { describe, expect, test } from "bun:test";
import { NOT_FOUND_CACHE_CONTROL, WAKATIME_CACHE_CONTROL, handleRequest } from "../src/api";
import payload from "./fixtures/payload.json";

const STORED = JSON.stringify(payload);
const BASE = "https://api.marcopisco.com";

const ORIGINS = "https://marcopisco.com,https://www.marcopisco.com";

function env(value: string | null = STORED, failing = false, origins: string = ORIGINS) {
  return {
    ALLOWED_ORIGINS: origins,
    STATS: {
      async get() {
        if (failing) throw new Error("kv exploded at secret/path.ts:42");
        return value;
      },
    } as unknown as KVNamespace,
  };
}

const call = (path: string, init?: RequestInit, e = env()) => handleRequest(new Request(BASE + path, init), e);

describe("GET /wakatime", () => {
  test("200 with the stored JSON body verbatim", async () => {
    const res = await call("/wakatime");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(STORED);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  });

  test("Cache-Control is exactly the C5 value", async () => {
    const res = await call("/wakatime");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=3600, stale-while-revalidate=3600");
    expect(WAKATIME_CACHE_CONTROL).toBe("public, max-age=300, s-maxage=3600, stale-while-revalidate=3600");
  });

  test.each(["https://marcopisco.com", "https://www.marcopisco.com"])(
    "allowed Origin %s is echoed with Vary: Origin",
    async (origin) => {
      const res = await call("/wakatime", { headers: { Origin: origin } });
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
      expect(res.headers.get("Vary")).toBe("Origin");
    },
  );

  test.each([
    "https://evil.test",
    "https://marcopisco.com.evil.test",
    "null",
    "https://abc.marcopiscocom.pages.dev",
  ])("other Origin %s gets no CORS header but keeps Vary", async (origin) => {
    const res = await call("/wakatime", { headers: { Origin: origin } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");
  });

  test("no Origin header gives 200, Vary and no ACAO", async () => {
    const res = await call("/wakatime");
    expect(res.status).toBe(200);
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  test("HEAD has same status and headers, empty body", async () => {
    const get = await call("/wakatime", { headers: { Origin: "https://marcopisco.com" } });
    const head = await call("/wakatime", { method: "HEAD", headers: { Origin: "https://marcopisco.com" } });
    expect(head.status).toBe(200);
    for (const h of ["Cache-Control", "Content-Type", "Vary", "Access-Control-Allow-Origin"]) {
      expect(head.headers.get(h)).toBe(get.headers.get(h));
    }
    expect(await head.text()).toBe("");
  });

  test("query string is ignored", async () => {
    const res = await call("/wakatime?x=1");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(STORED);
  });

  test("empty KV gives 503 not ready, no-store (GET and HEAD)", async () => {
    for (const method of ["GET", "HEAD"]) {
      const res = await call("/wakatime", { method }, env(null));
      expect(res.status).toBe(503);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Content-Type")).toContain("application/json");
      if (method === "GET") expect(await res.text()).toBe('{"error":"not ready"}');
    }
  });

  test("KV read failure gives 503 no-store without a stack", async () => {
    const res = await call("/wakatime", undefined, env(STORED, true));
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("exploded");
    expect(text).not.toContain(".ts");
  });
});

describe("ALLOWED_ORIGINS variable", () => {
  const withOrigins = (origins: string) => env(STORED, false, origins);
  const get = (origin: string, e: ReturnType<typeof env>) =>
    call("/wakatime", { headers: { Origin: origin } }, e);

  test("a listed origin is echoed", async () => {
    const res = await get("https://example.org", withOrigins("https://example.org"));
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://example.org");
  });

  test("an origin not in the list gets no ACAO", async () => {
    const res = await get("https://marcopisco.com", withOrigins("https://example.org"));
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");
  });

  test("whitespace and empty entries in the list are tolerated", async () => {
    const e = withOrigins("  https://a.test ,, https://b.test  ,");
    expect((await get("https://a.test", e)).headers.get("Access-Control-Allow-Origin")).toBe("https://a.test");
    expect((await get("https://b.test", e)).headers.get("Access-Control-Allow-Origin")).toBe("https://b.test");
  });

  test.each(["", "  ", ",", "*"])("empty variable %p answers with ACAO * (the data is public)", async (value) => {
    const res = await get("https://anything.test", withOrigins(value));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  test("missing variable answers with ACAO *, with or without an Origin header", async () => {
    const e = { STATS: env().STATS } as unknown as ReturnType<typeof env>;
    const withOrigin = await get("https://marcopisco.com", e);
    expect(withOrigin.status).toBe(200);
    expect(withOrigin.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const without = await call("/wakatime", undefined, e);
    expect(without.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  test("empty variable also opens the preflight answer", async () => {
    const res = await call("/wakatime", { method: "OPTIONS", headers: { Origin: "https://x.test" } }, withOrigins(""));
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});

describe("OPTIONS /wakatime", () => {
  test("allowed origin gets preflight answer", async () => {
    const res = await call("/wakatime", { method: "OPTIONS", headers: { Origin: "https://marcopisco.com" } });
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Methods")).toBe("GET, HEAD, OPTIONS");
    expect(res.headers.get("Access-Control-Max-Age")).toBe("86400");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://marcopisco.com");
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(await res.text()).toBe("");
  });

  test("other origin gets no ACAO", async () => {
    const res = await call("/wakatime", { method: "OPTIONS", headers: { Origin: "https://evil.test" } });
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");
  });
});

describe("other requests", () => {
  test.each(["POST", "PUT", "DELETE", "PATCH"])("%s /wakatime is 405", async (method) => {
    const res = await call("/wakatime", { method, body: "x" });
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET, HEAD, OPTIONS");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  test("/ redirects to /wakatime", async () => {
    const res = await call("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/wakatime");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  test("POST / is 404", async () => {
    expect((await call("/", { method: "POST", body: "x" })).status).toBe(404);
  });

  test.each(["/wakatime/", "/WAKATIME", "/wakatime/x", "/favicon.ico"])("%s is 404", async (path) => {
    const res = await call(path);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe(NOT_FOUND_CACHE_CONTROL);
    expect(NOT_FOUND_CACHE_CONTROL).toBe("public, max-age=3600");
    expect(await res.text()).toBe('{"error":"not found"}');
  });

  test("every response has nosniff", async () => {
    const responses = [
      await call("/wakatime"),
      await call("/nope"),
      await call("/wakatime", { method: "POST" }),
      await call("/wakatime", { method: "OPTIONS" }),
      await call("/wakatime", undefined, env(null)),
    ];
    for (const r of responses) expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

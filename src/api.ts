import { KV_KEY } from "./wakatime";

export const WAKATIME_CACHE_CONTROL = "public, max-age=300, s-maxage=3600, stale-while-revalidate=3600";
export const NOT_FOUND_CACHE_CONTROL = "public, max-age=3600";

const NO_STORE = "no-store";
const WAKATIME_PATH = "/wakatime";
const ALLOWED_METHODS = "GET, HEAD, OPTIONS";
const PREFLIGHT_MAX_AGE = "86400";
const JSON_TYPE = "application/json; charset=utf-8";

export interface ApiEnv {
  STATS: KVNamespace;
  ALLOWED_ORIGINS?: string;
}

function parseOrigins(list: string | undefined): string[] {
  return (list ?? "").split(",").map((o) => o.trim()).filter((o) => o !== "" && o !== "*");
}

function corsHeaders(request: Request, allowedOrigins: string): Headers {
  const headers = new Headers({ Vary: "Origin" });
  const allowList = parseOrigins(allowedOrigins);
  if (allowList.length === 0) {
    headers.set("Access-Control-Allow-Origin", "*");
    return headers;
  }
  const origin = request.headers.get("Origin");
  if (origin !== null && allowList.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function respond(request: Request, status: number, body: string | null, extra: Record<string, string>, allowedOrigins?: string): Response {
  const headers = allowedOrigins !== undefined ? corsHeaders(request, allowedOrigins) : new Headers();
  headers.set("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  const sendBody = body !== null && request.method !== "HEAD";
  return new Response(sendBody ? body : null, { status, headers });
}

const json = (request: Request, status: number, body: string, cacheControl: string, allowedOrigins?: string) =>
  respond(request, status, body, { "Content-Type": JSON_TYPE, "Cache-Control": cacheControl }, allowedOrigins);

export async function handleRequest(request: Request, env: ApiEnv): Promise<Response> {
  const { pathname } = new URL(request.url);

  // Only previews reach "/" (the live route is /wakatime*): the pull request bot links there.
  if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
    return respond(request, 302, null, { Location: WAKATIME_PATH, "Cache-Control": NO_STORE });
  }

  if (pathname !== WAKATIME_PATH) {
    return json(request, 404, '{"error":"not found"}', NOT_FOUND_CACHE_CONTROL);
  }

  if (request.method === "OPTIONS") {
    const res = respond(request, 204, null, {
      "Access-Control-Allow-Methods": ALLOWED_METHODS,
      "Access-Control-Max-Age": PREFLIGHT_MAX_AGE,
    }, env.ALLOWED_ORIGINS ?? "");
    return res;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return respond(request, 405, null, { Allow: ALLOWED_METHODS, "Cache-Control": NO_STORE });
  }

  let stored: string | null;
  try {
    stored = await env.STATS.get(KV_KEY);
  } catch {
    return json(request, 503, '{"error":"unavailable"}', NO_STORE);
  }
  if (stored === null) return json(request, 503, '{"error":"not ready"}', NO_STORE);
  return json(request, 200, stored, WAKATIME_CACHE_CONTROL, env.ALLOWED_ORIGINS ?? "");
}

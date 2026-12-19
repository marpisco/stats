export type LanguageShare = { name: string; seconds: number; percent: number };
export type RangeStats = { start: string; end: string; totalSeconds: number; languages: LanguageShare[] };
export type WakaTimePayload = { updatedAt: string; lastWeek: RangeStats; allTime: RangeStats };

export const TOP_LANGUAGES = 8;

const BAD_SHAPE = "unexpected WakaTime response";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function fail(): never {
  throw new Error(BAD_SHAPE);
}

function parseLanguage(raw: unknown): LanguageShare {
  if (!isObj(raw) || typeof raw.name !== "string" || !isNum(raw.total_seconds) || !isNum(raw.percent)) fail();
  return {
    name: raw.name,
    seconds: Math.round(raw.total_seconds),
    percent: Math.round(raw.percent * 100) / 100,
  };
}

export function trimRange(raw: unknown): RangeStats {
  if (!isObj(raw) || !isObj(raw.data)) fail();
  const { start, end, total_seconds, total_seconds_including_other_language, languages } = raw.data;
  if (typeof start !== "string" || typeof end !== "string" || !isNum(total_seconds) || !Array.isArray(languages)) fail();
  return {
    start: start.slice(0, 10),
    end: end.slice(0, 10),
    totalSeconds: Math.round(isNum(total_seconds_including_other_language) ? total_seconds_including_other_language : total_seconds),
    languages: languages
      .map(parseLanguage)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, TOP_LANGUAGES),
  };
}

export function buildPayload(lastWeek: RangeStats, allTime: RangeStats, now: Date): WakaTimePayload {
  return {
    updatedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    lastWeek,
    allTime,
  };
}

export const KV_KEY = "wakatime";
export const WAKATIME_API = "https://wakatime.com/api/v1/users/current/stats";

export type StatsRange = "last_7_days" | "all_time";

export const USER_AGENT = "stats-worker (+https://github.com/marpisco/stats)";
const MAX_REASON = 300;

function redact(text: string, token: string): string {
  if (!token) return text;
  return text.split(`Bearer ${token}`).join("[redacted]").split(token).join("[redacted]");
}

// WakaTime's own explanation of a failure: JSON error/errors, else the raw text.
async function errorReason(response: Response, token: string): Promise<string> {
  let text: string;
  try {
    text = redact(await response.text(), token);
  } catch {
    return "";
  }
  let reason = text;
  try {
    const body: unknown = JSON.parse(text);
    if (isObj(body)) {
      if (typeof body.error === "string") reason = body.error;
      else if (Array.isArray(body.errors) && body.errors.every((e) => typeof e === "string")) reason = body.errors.join("; ");
    }
  } catch {
    // not JSON: use the text as is
  }
  return reason.replace(/\s*[\r\n]+\s*/g, " ").trim().slice(0, MAX_REASON);
}

export async function fetchRange(range: StatsRange, token: string, fetchImpl: typeof fetch): Promise<RangeStats> {
  const response = await fetchImpl(`${WAKATIME_API}/${range}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });
  // Exactly 200: 202 means WakaTime is still computing (pending_update).
  if (response.status !== 200) {
    const reason = await errorReason(response, token);
    throw new Error(`WakaTime answered ${response.status} for ${range}${reason ? `: ${reason}` : ""}`);
  }
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error(`WakaTime sent invalid JSON for ${range}`);
  }
  return trimRange(raw);
}

export interface WakaTimeEnv {
  STATS: KVNamespace;
  WAKATIME_TOKEN?: string;
  // Legacy name of the same secret; still holds a personal OAuth token.
  WAKATIME_API_KEY?: string;
}

export async function refresh(env: WakaTimeEnv, fetchImpl: typeof fetch, now: Date): Promise<void> {
  const token = env.WAKATIME_TOKEN || env.WAKATIME_API_KEY;
  if (!token) throw new Error("WAKATIME_TOKEN is not set");
  const [lastWeek, allTime] = await Promise.all([
    fetchRange("last_7_days", token, fetchImpl),
    fetchRange("all_time", token, fetchImpl),
  ]);
  // No expirationTtl: stale data beats a 503 after a WakaTime outage.
  await env.STATS.put(KV_KEY, JSON.stringify(buildPayload(lastWeek, allTime, now)));
}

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
  const { start, end, total_seconds, languages } = raw.data;
  if (typeof start !== "string" || typeof end !== "string" || !isNum(total_seconds) || !Array.isArray(languages)) fail();
  return {
    start: start.slice(0, 10),
    end: end.slice(0, 10),
    totalSeconds: Math.round(total_seconds),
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

export async function fetchRange(range: StatsRange, apiKey: string, fetchImpl: typeof fetch): Promise<RangeStats> {
  const response = await fetchImpl(`${WAKATIME_API}/${range}`, {
    method: "GET",
    headers: { Authorization: `Basic ${btoa(apiKey)}` },
  });
  // Exactly 200: 202 means WakaTime is still computing (pending_update).
  if (response.status !== 200) throw new Error(`WakaTime answered ${response.status} for ${range}`);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error(`WakaTime sent invalid JSON for ${range}`);
  }
  return trimRange(raw);
}

export async function refresh(
  env: { STATS: KVNamespace; WAKATIME_API_KEY: string },
  fetchImpl: typeof fetch,
  now: Date,
): Promise<void> {
  const [lastWeek, allTime] = await Promise.all([
    fetchRange("last_7_days", env.WAKATIME_API_KEY, fetchImpl),
    fetchRange("all_time", env.WAKATIME_API_KEY, fetchImpl),
  ]);
  // No expirationTtl: stale data beats a 503 after a WakaTime outage.
  await env.STATS.put(KV_KEY, JSON.stringify(buildPayload(lastWeek, allTime, now)));
}

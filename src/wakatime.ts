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

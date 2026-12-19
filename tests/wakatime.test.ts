import { describe, expect, test } from "bun:test";
import { buildPayload, trimRange } from "../src/wakatime";
import weekFixture from "./fixtures/wakatime-last-7-days.json";
import allFixture from "./fixtures/wakatime-all-time.json";

const clone = <T>(v: T): T => structuredClone(v);

describe("trimRange", () => {
  test("keeps at most 8 languages sorted by seconds, descending", () => {
    const r = trimRange(weekFixture);
    expect(r.languages).toHaveLength(8);
    for (let i = 1; i < r.languages.length; i++) {
      expect(r.languages[i - 1].seconds).toBeGreaterThanOrEqual(r.languages[i].seconds);
    }
  });

  test("rounds seconds to integers and percent to 2 decimals", () => {
    const r = trimRange(weekFixture);
    expect(r.totalSeconds).toBe(80280);
    const cs = r.languages.find((l) => l.name === "C#")!;
    expect(cs.seconds).toBe(3600);
    expect(cs.percent).toBe(4.48);
  });

  test("uses total_seconds_including_other_language when both fields are present", () => {
    const raw = { data: { ...weekFixture.data, total_seconds_including_other_language: 100000.4 } };
    expect(trimRange(raw).totalSeconds).toBe(100000);
  });

  test("uses total_seconds when only that field is present", () => {
    expect(trimRange(weekFixture).totalSeconds).toBe(80280);
  });

  test.each([
    ["string", "100000"],
    ["null", null],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("falls back to total_seconds when the including-other value is %s", (_label, bad) => {
    const raw = { data: { ...weekFixture.data, total_seconds_including_other_language: bad } };
    expect(trimRange(raw).totalSeconds).toBe(80280);
  });

  test("cuts start and end to YYYY-MM-DD", () => {
    const r = trimRange(weekFixture);
    expect(r.start).toBe("2026-12-12");
    expect(r.end).toBe("2026-12-18");
  });

  test("keeps Other and odd names as WakaTime sends them", () => {
    const raw = clone(weekFixture);
    raw.data.languages = [
      { name: "<b>x</b> & y", total_seconds: 5, percent: 1 },
      { name: "Other", total_seconds: 4, percent: 1 },
    ];
    const names = trimRange(raw).languages.map((l) => l.name);
    expect(names).toEqual(["<b>x</b> & y", "Other"]);
  });

  test.each([
    ["null", null],
    ["empty object", {}],
    ["empty data", { data: {} }],
    ["total_seconds string", { data: { ...weekFixture.data, total_seconds: "80" } }],
    ["start missing", { data: { ...weekFixture.data, start: undefined } }],
    ["languages not an array", { data: { ...weekFixture.data, languages: {} } }],
    ["languages missing", { data: { ...weekFixture.data, languages: undefined } }],
    ["language with string seconds", { data: { ...weekFixture.data, languages: [{ name: "a", total_seconds: "1", percent: 1 }] } }],
  ])("throws on %s", (_label, raw) => {
    expect(() => trimRange(raw)).toThrow("unexpected WakaTime response");
  });

  test("accepts an empty languages array", () => {
    const raw = { data: { ...weekFixture.data, languages: [] } };
    expect(trimRange(raw).languages).toEqual([]);
  });
});

describe("buildPayload", () => {
  const week = trimRange(weekFixture);
  const all = trimRange(allFixture);

  test("sets updatedAt to now without milliseconds", () => {
    const p = buildPayload(week, all, new Date("2026-12-19T10:00:00.123Z"));
    expect(p.updatedAt).toBe("2026-12-19T10:00:00Z");
  });

  test("JSON has exactly the C5 keys", () => {
    const p = buildPayload(week, all, new Date("2026-12-19T10:00:00Z"));
    expect(Object.keys(p)).toEqual(["updatedAt", "lastWeek", "allTime"]);
    expect(Object.keys(p.lastWeek)).toEqual(["start", "end", "totalSeconds", "languages"]);
    expect(Object.keys(p.lastWeek.languages[0])).toEqual(["name", "seconds", "percent"]);
  });
});

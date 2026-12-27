import { expect, test } from "bun:test";
import { previewNamespaceId, testPayload, type Config } from "../scripts/seed-preview";

const config: Config = JSON.parse(await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text());
const productionId = config.env!.production!.kv_namespaces![0].id!;

const withPreviewId = (id?: string): Config => {
  const copy = structuredClone(config);
  copy.env!.production!.previews!.kv_namespaces = [{ binding: "STATS", id }];
  return copy;
};

test("seeds the previews namespace, not the production one", () => {
  const id = previewNamespaceId(config);
  expect(id).toBe(config.env!.production!.previews!.kv_namespaces![0].id!);
  expect(id).not.toBe(productionId);
});

test("refuses the production id", () => {
  expect(() => previewNamespaceId(withPreviewId(productionId))).toThrow("production");
  const topLevel: Config = { ...withPreviewId("abc"), kv_namespaces: [{ binding: "STATS", id: "abc" }] };
  expect(() => previewNamespaceId(topLevel)).toThrow("production");
});

test("refuses a config without a previews id", () => {
  expect(() => previewNamespaceId(withPreviewId(undefined))).toThrow("no STATS namespace id");
  expect(() => previewNamespaceId({})).toThrow("no STATS namespace id");
});

test("payload is dated to the week before now and marked as test data", () => {
  const p = testPayload(new Date("2027-03-10T12:00:00.500Z"));
  expect(p.updatedAt).toBe("2027-03-10T12:00:00Z");
  expect([p.lastWeek.start, p.lastWeek.end, p.allTime.end]).toEqual(["2027-03-03", "2027-03-09", "2027-03-09"]);
  expect(p.lastWeek.languages[0].name).toEndWith("(test data)");
  expect(p.allTime.languages[0].name).toEndWith("(test data)");
});

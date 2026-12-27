// Puts a test payload in the preview KV namespace (previews run no cron), dated to the week before now.
// Flags: --local (local KV instead of the remote one), --dry-run (print, run nothing).
import { buildPayload, KV_KEY, trimRange, type RangeStats, type WakaTimePayload } from "../src/wakatime";
import allFixture from "../tests/fixtures/wakatime-all-time.json";
import weekFixture from "../tests/fixtures/wakatime-last-7-days.json";

type Kv = { binding: string; id?: string };
export type Config = {
  kv_namespaces?: Kv[];
  env?: { production?: { kv_namespaces?: Kv[]; previews?: { kv_namespaces?: Kv[] } } };
};

// The namespace to write to. Throws unless it is certainly not one that production reads.
export function previewNamespaceId(config: Config): string {
  const production = config.env?.production;
  const id = production?.previews?.kv_namespaces?.find((n) => n.binding === "STATS")?.id;
  if (!id) throw new Error("env.production.previews has no STATS namespace id");
  const live = [...(config.kv_namespaces ?? []), ...(production?.kv_namespaces ?? [])];
  if (live.some((n) => n.id === id)) throw new Error("the previews namespace is the production one");
  return id;
}

export function testPayload(now: Date): WakaTimePayload {
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  // Marked in a language name: it is free text, so consumers see it without any change of format.
  const mark = (range: RangeStats): RangeStats => ({
    ...range,
    languages: range.languages.map((l, i) => (i === 0 ? { ...l, name: `${l.name} (test data)` } : l)),
  });
  return buildPayload(
    mark({ ...trimRange(weekFixture), start: daysAgo(7), end: daysAgo(1) }),
    mark({ ...trimRange(allFixture), end: daysAgo(1) }),
    now,
  );
}

async function main(args: string[]): Promise<number> {
  // a mistyped --dry-run must not turn into a remote write
  const unknown = args.filter((a) => a !== "--local" && a !== "--dry-run");
  if (unknown.length) throw new Error(`unknown argument ${unknown.join(" ")}`);

  const config: Config = JSON.parse(await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text());
  // node, not bunx: in the Workers Builds image bunx splits arguments at their spaces
  const command = [
    "node", "node_modules/wrangler/bin/wrangler.js", "kv", "key", "put", KV_KEY, JSON.stringify(testPayload(new Date())),
    "--namespace-id", previewNamespaceId(config), args.includes("--local") ? "--local" : "--remote",
  ];
  if (args.includes("--dry-run")) {
    console.log(command.map((a) => (a.startsWith("{") ? `'${a.replaceAll("'", "'\\''")}'` : a)).join(" "));
    return 0;
  }
  return Bun.spawnSync(command, { cwd: `${import.meta.dir}/..`, stdio: ["inherit", "inherit", "inherit"] }).exitCode ?? 1;
}

if (import.meta.main) {
  try {
    process.exit(await main(Bun.argv.slice(2)));
  } catch (error) {
    console.error(`seed:preview refused: ${error instanceof Error ? error.message : "unknown error"}`);
    process.exit(1);
  }
}

// Phase 0, step 4: read-only live calls against all four servers.
//   get_addresses -> restaurant search -> Instamart "balloons" ->
//   Scenes listing -> Dineout search for 8 -> Dineout slots next Saturday.
// Saves each call's raw structuredContent (PII redacted) to docs/mcp-samples/
// and a summary to docs/mcp-samples/README.md.
//
// Every ID and coordinate comes from an earlier response (or from your
// .env.local). No order, checkout, booking or cart tool is called: lib/mcp.ts
// refuses them without allowSideEffects, and this script never passes it.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { callTool, closeAll, NotLoggedInError, type ServerName, type ToolCallOutcome } from "../lib/mcp";
import { redact, redactText } from "../lib/redact";

const OUT_DIR = path.join(process.cwd(), "docs", "mcp-samples");
const env = process.env;
const FOOD_QUERY = env.SMOKE_FOOD_QUERY ?? "cake";
const IM_QUERY = env.SMOKE_INSTAMART_QUERY ?? "balloons";
const DINEOUT_QUERY = env.SMOKE_DINEOUT_QUERY ?? "dinner";
const PARTY_SIZE = 8;

// Live response shapes are only partly documented, so this script reads them loosely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

type Row = { step: string; outcome?: ToolCallOutcome; note: string };
const rows: Row[] = [];

/** Swiggy may wrap the payload in { data }; flatten it either way. */
function payload(outcome?: ToolCallOutcome): Loose {
  const d = (outcome?.data ?? {}) as Loose;
  return d.data && typeof d.data === "object" && !Array.isArray(d.data) ? { ...d, ...d.data } : d;
}

async function step(
  label: string,
  server: ServerName,
  tool: string,
  args: Record<string, unknown>,
  describe: (p: Loose) => string,
): Promise<ToolCallOutcome | undefined> {
  process.stdout.write(`${label} ... `);
  let outcome: ToolCallOutcome | undefined;
  let note: string;
  try {
    outcome = await callTool(server, tool, args);
    note = outcome.ok ? describe(payload(outcome)) : `error: ${outcome.error}`;
  } catch (e) {
    if (e instanceof NotLoggedInError) throw e;
    note = `threw: ${e instanceof Error ? e.message : String(e)}`;
  }
  console.log(`${note}${outcome ? ` (${outcome.latencyMs} ms, ${outcome.source})` : ""}`);
  rows.push({ step: label, outcome, note });

  if (outcome) {
    await mkdir(OUT_DIR, { recursive: true });
    const file = path.join(OUT_DIR, `${server}__${tool}.json`);
    await writeFile(
      file,
      JSON.stringify(
        {
          server,
          tool,
          args: redact(args),
          calledAt: new Date().toISOString(),
          ok: outcome.ok,
          latencyMs: outcome.latencyMs,
          source: outcome.source,
          // Raw structuredContent when present; the parsed envelope otherwise.
          structuredContent: outcome.source === "structuredContent" ? redact(outcome.data) : null,
          envelopeData: outcome.source === "envelope" ? redact(outcome.data) : null,
          // Only kept when there's no structured payload, to show what came back.
          contentText: outcome.source === "structuredContent" ? undefined : redactText(outcome.text ?? "").slice(0, 4000),
          error: outcome.error,
        },
        null,
        2,
      ) + "\n",
    );
  }
  return outcome;
}

function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

const count = (x: unknown) => (Array.isArray(x) ? x.length : 0);
const names = (xs: unknown, key: string, n = 3) =>
  Array.isArray(xs) ? xs.slice(0, n).map((x) => x?.[key]).filter(Boolean).join(", ") : "";

async function main() {

  // 1. Addresses (Food and Instamart should share them).
  const food = await step("Food get_addresses", "food", "get_addresses", {}, (p) =>
    `${count(p.addresses)} addresses, default ${p.resolution?.defaultAddressId ? "set" : "not set"}; tags: ${names(p.addresses, "addressCategory") || "-"}`,
  );
  const fp = payload(food);
  const addressId: string | undefined =
    env.SMOKE_ADDRESS_ID ?? fp.resolution?.defaultAddressId ?? fp.addresses?.[0]?.id;
  if (!addressId) {
    console.error("\nNo saved address on this Swiggy account. Add one in the Swiggy app, then rerun.");
    return finish();
  }
  const foodIds = new Set<string>((fp.addresses ?? []).map((a: { id: string }) => a.id));

  const im = await step("Instamart get_addresses", "im", "get_addresses", {}, (p) => {
    const same = (p.addresses ?? []).filter((a: { id: string }) => foodIds.has(a.id)).length;
    return `${count(p.addresses)} addresses, ${same} share an id with Food`;
  });
  void im;

  // 2. Food: one restaurant search, plus a dish search for the cake.
  await step(`Food search_restaurants "${FOOD_QUERY}"`, "food", "search_restaurants", { query: FOOD_QUERY, addressId }, (p) =>
    `${count(p.restaurants)} restaurants (${names(p.restaurants, "name")}), ${count(p.dishes)} dishes`,
  );
  await step(`Food search_menu "eggless ${FOOD_QUERY}"`, "food", "search_menu", { query: `eggless ${FOOD_QUERY}`, addressId }, (p) =>
    `${count(p.dishes ?? p.items)} dishes (${names(p.dishes ?? p.items, "name")})`,
  );

  // 3. Instamart: balloons.
  await step(`Instamart search_products "${IM_QUERY}"`, "im", "search_products", { query: IM_QUERY, addressId }, (p) =>
    `${count(p.products)} products (${names(p.products, "displayName")})`,
  );

  // 4. Scenes: saved locations, then one listing. Its response echoes the
  //    resolved coordinates, which Dineout needs.
  const locs = await step("Scenes get_saved_locations", "scenes", "get_saved_locations", {}, (p) => {
    const same = (p.locations ?? []).filter((l: { id: string }) => foodIds.has(l.id)).length;
    return `${count(p.locations)} locations, ${same} share an id with Food`;
  });
  const sceneIds = new Set<string>((payload(locs).locations ?? []).map((l: { id: string }) => l.id));
  const scenesArgs = sceneIds.has(addressId) || !sceneIds.size ? { addressId } : { addressId: [...sceneIds][0] };
  const scenes = await step("Scenes discover_events", "scenes", "discover_events", scenesArgs, (p) =>
    `${count(p.events)} events (${names(p.events, "eventName")}); chips: ${names(p.collectionChips, "label", 5) || "-"}`,
  );

  // 5. Dineout: needs latitude/longitude. From .env.local, else from Scenes' echo.
  const sp = { ...payload(scenes), ...(scenes?.envelopeExtras ?? {}) };
  const lat = env.SMOKE_LAT ? Number(env.SMOKE_LAT) : typeof sp.latitude === "number" ? sp.latitude : undefined;
  const lng = env.SMOKE_LNG ? Number(env.SMOKE_LNG) : typeof sp.longitude === "number" ? sp.longitude : undefined;
  if (lat === undefined || lng === undefined) {
    const note = "skipped: no coordinates (Scenes didn't echo them). Set SMOKE_LAT and SMOKE_LNG in .env.local.";
    console.log(`Dineout ... ${note}`);
    rows.push({ step: "Dineout search_restaurants_dineout", note });
    return finish();
  }
  const coordSource = env.SMOKE_LAT ? ".env.local" : "Scenes location echo";

  const dineout = await step(
    `Dineout search_restaurants_dineout "${DINEOUT_QUERY}" (for ${PARTY_SIZE})`,
    "dineout",
    "search_restaurants_dineout",
    { query: DINEOUT_QUERY, latitude: lat, longitude: lng },
    (p) => `${count(p.restaurants)} restaurants (${names(p.restaurants, "name")}); coords from ${coordSource}; no party-size filter exists`,
  );
  const dp = payload(dineout);
  const first = dp.restaurants?.[0];
  if (!first?.id) return finish();

  const date = nextSaturday();
  await step(`Dineout get_available_slots ${date}`, "dineout", "get_available_slots", {
    restaurantId: first.id,
    date,
    latitude: typeof dp.latitude === "number" ? dp.latitude : lat,
    longitude: typeof dp.longitude === "number" ? dp.longitude : lng,
  }, (p) => {
    const slots: Array<{ displayTime?: string; availableInventory?: number; isFree?: boolean }> = p.slots ?? [];
    const evening = slots.filter((s) => /^(7|8|9)[:.]|^(19|20|21):/.test(s.displayTime ?? ""));
    const free = slots.filter((s) => s.isFree).length;
    return `${slots.length} slots at ${first.name} (${free} free); evening: ${evening.slice(0, 4).map((s) => `${s.displayTime} inv ${s.availableInventory}`).join(", ") || "none"}`;
  });

  return finish();
}

async function finish() {
  await mkdir(OUT_DIR, { recursive: true });
  const lines = [
    "# Smoke test samples",
    "",
    `Generated by \`npm run mcp:smoke\` on ${new Date().toISOString()}. Read-only calls only.`,
    "Addresses, phone numbers and your coordinates are redacted. Check before committing.",
    "",
    "| Step | Result | ms | Payload from |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.step} | ${r.note.replace(/\|/g, "/")} | ${r.outcome?.latencyMs ?? ""} | ${r.outcome?.source ?? ""} |`),
    "",
  ];
  await writeFile(path.join(OUT_DIR, "README.md"), lines.join("\n"));
  console.log("\nSamples -> docs/mcp-samples/ (summary in README.md)");
  await closeAll();
}

main().catch(async (e) => {
  console.error(`\n${e instanceof Error ? e.message : e}`);
  await closeAll();
  process.exit(1);
});

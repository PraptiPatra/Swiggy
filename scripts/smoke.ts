/**
 * npm run mcp:smoke
 * Read-only smoke test against the live Swiggy MCP servers:
 *   food.get_addresses → food.search_restaurants → im.get_addresses → im.search_products("balloons")
 *   → scenes.get_saved_locations → scenes.discover_events → dineout.search_restaurants_dineout
 *   → dineout.get_available_slots (next Saturday, to check an 8pm slot for 8)
 * Saves raw structuredContent to docs/mcp-samples/. Calls no order, checkout,
 * booking or cart tool (lib/mcp.ts refuses them anyway).
 *
 * Optional env: SMOKE_ADDRESS_ID, SMOKE_LAT + SMOKE_LNG, SMOKE_FOOD_QUERY (default "cake"),
 * SMOKE_DINEOUT_QUERY (default "casual dining").
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { callTool, closeAll, type ServerName, type ToolCallResult } from "../lib/mcp";

const OUT = path.join(process.cwd(), "docs", "mcp-samples");
const summary: Array<Record<string, unknown>> = [];

/** Address samples are committed to git, so strip personal fields. */
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) =>
        /phone|mobile|email|addressLine|fullAddress|receiver|userName|flat|house|landmark/i.test(k)
          ? [k, "[redacted]"]
          : [k, redact(v)],
      ),
    );
  }
  return value;
}

/** Swiggy payloads are { success, data } envelopes or bare data; return the data part. */
function dataOf(r: ToolCallResult): Record<string, unknown> {
  const d = r.data as Record<string, unknown> | undefined;
  if (d && typeof d === "object" && "data" in d && d.data && typeof d.data === "object") {
    return d.data as Record<string, unknown>;
  }
  return d ?? {};
}

async function step(
  server: ServerName,
  tool: string,
  args: Record<string, unknown>,
  opts: { personal?: boolean; note?: (r: ToolCallResult) => Record<string, unknown> } = {},
): Promise<ToolCallResult | undefined> {
  process.stdout.write(`→ ${server}.${tool} ${JSON.stringify(args)} ... `);
  let r: ToolCallResult;
  try {
    r = await callTool(server, tool, args);
  } catch (e) {
    console.log(`✗ ${(e as Error).message}`);
    summary.push({ server, tool, args, ok: false, error: (e as Error).message });
    return undefined;
  }
  const sample = {
    server, tool,
    args: opts.personal ? redact(args) : args,
    ok: r.ok, latencyMs: r.latencyMs, fromEnvelope: r.fromEnvelope,
    structuredContent: opts.personal ? redact(r.data) : r.data,
    contentText: opts.personal ? "[redacted]" : r.text,
    error: r.error,
  };
  await writeFile(path.join(OUT, `${server}__${tool}.json`), JSON.stringify(sample, null, 2) + "\n");
  const facts = r.ok && opts.note ? opts.note(r) : {};
  console.log(`${r.ok ? "✓" : "✗"} ${r.latencyMs}ms${r.fromEnvelope ? " (envelope, no structuredContent)" : ""}`);
  if (!r.ok) console.log(`   error: ${r.error?.slice(0, 300)}`);
  for (const [k, v] of Object.entries(facts)) console.log(`   ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
  summary.push({ server, tool, ok: r.ok, latencyMs: r.latencyMs, fromEnvelope: r.fromEnvelope, ...facts, error: r.error?.slice(0, 500) });
  return r;
}

function nextSaturdayIST(): string {
  const now = new Date(Date.now() + 5.5 * 3600_000); // shift to IST, read UTC fields
  const add = (6 - now.getUTCDay() + 7) % 7 || 7;
  const sat = new Date(now.getTime() + add * 86400_000);
  return sat.toISOString().slice(0, 10);
}

type Named = { id?: string; name?: string; [k: string]: unknown };
const names = (arr: unknown, n = 5) =>
  Array.isArray(arr) ? (arr as Named[]).slice(0, n).map((x) => x.name ?? x.displayName ?? x.eventName ?? x.id) : [];

async function main() {
  await mkdir(OUT, { recursive: true });

  // 1. Food addresses
  const addr = await step("food", "get_addresses", {}, {
    personal: true,
    note: (r) => {
      const d = dataOf(r) as { addresses?: Named[]; resolution?: Record<string, unknown> };
      return {
        addresses: (d.addresses ?? []).map((a) => `${a.id} (${a.addressTag ?? a.addressCategory ?? "untagged"})`),
        defaultAddressId: d.resolution?.defaultAddressId,
      };
    },
  });
  const addrData = addr ? (dataOf(addr) as { addresses?: Named[]; resolution?: { defaultAddressId?: string } }) : {};
  const addressId =
    process.env.SMOKE_ADDRESS_ID ?? addrData.resolution?.defaultAddressId ?? addrData.addresses?.[0]?.id;
  if (!addressId) {
    console.log("\nNo saved address on this Swiggy account. Add one in the Swiggy app, or set SMOKE_ADDRESS_ID.");
  }

  // 2. Food restaurant search
  if (addressId) {
    await step("food", "search_restaurants", { query: process.env.SMOKE_FOOD_QUERY ?? "cake", addressId }, {
      note: (r) => ({ firstRestaurants: names((dataOf(r) as { restaurants?: unknown }).restaurants) }),
    });
  }

  // 3. Instamart: its own address list (IDs should match Food's), then balloons
  const imAddr = await step("im", "get_addresses", {}, {
    personal: true,
    note: (r) => ({
      sameIdsAsFood: JSON.stringify(((dataOf(r) as { addresses?: Named[] }).addresses ?? []).map((a) => a.id).sort()) ===
        JSON.stringify((addrData.addresses ?? []).map((a) => a.id).sort()),
    }),
  });
  const imIds = imAddr ? ((dataOf(imAddr) as { addresses?: Named[] }).addresses ?? []).map((a) => a.id) : [];
  const imAddressId = addressId && imIds.includes(addressId) ? addressId : imIds[0];
  if (imAddressId) {
    await step("im", "search_products", { query: "balloons", addressId: imAddressId }, {
      note: (r) => {
        const d = dataOf(r) as { products?: Named[] };
        return { firstProducts: names(d.products) };
      },
    });
  }

  // 4. Scenes: saved locations → events near the same address (also gives us lat/lng)
  let lat = process.env.SMOKE_LAT ? Number(process.env.SMOKE_LAT) : undefined;
  let lng = process.env.SMOKE_LNG ? Number(process.env.SMOKE_LNG) : undefined;
  const locs = await step("scenes", "get_saved_locations", {}, {
    personal: true,
    note: (r) => ({ locationIds: ((dataOf(r) as { locations?: Named[] }).locations ?? []).map((l) => l.id) }),
  });
  const locIds = locs ? ((dataOf(locs) as { locations?: Named[] }).locations ?? []).map((l) => l.id) : [];
  const scenesArgs: Record<string, unknown> =
    lat !== undefined && lng !== undefined
      ? { latitude: lat, longitude: lng }
      : { addressId: addressId && locIds.includes(addressId) ? addressId : locIds[0] };
  if (scenesArgs.addressId || scenesArgs.latitude !== undefined) {
    const ev = await step("scenes", "discover_events", scenesArgs, {
      note: (r) => {
        const d = dataOf(r) as { events?: Array<{ eventName: string; date: string; price: string }> };
        return {
          eventCount: d.events?.length ?? 0,
          firstEvents: (d.events ?? []).slice(0, 5).map((e) => `${e.eventName} · ${e.date} · ${e.price}`),
        };
      },
    });
    // Swiggy docs: with addressId, the resolved coordinates are only in the content text.
    const m = ev?.text.match(/Location context: latitude=(-?\d+(?:\.\d+)?), longitude=(-?\d+(?:\.\d+)?)/);
    if (m && lat === undefined) {
      lat = Number(m[1]);
      lng = Number(m[2]);
      console.log(`   coordinates from Scenes location context: ${lat}, ${lng}`);
    }
  }

  // 5. Dineout search + slots for next Saturday (party of 8 is a book_table arg, 1-20)
  if (lat !== undefined && lng !== undefined) {
    const dn = await step("dineout", "search_restaurants_dineout",
      { query: process.env.SMOKE_DINEOUT_QUERY ?? "casual dining", latitude: lat, longitude: lng, limit: 10 }, {
        note: (r) => {
          const d = dataOf(r) as { restaurants?: Array<Named & { costForTwo?: string; locality?: string }> };
          return {
            firstRestaurants: (d.restaurants ?? []).slice(0, 5).map((x) => `${x.name} · ${x.locality} · ${x.costForTwo}`),
          };
        },
      });
    const first = dn ? ((dataOf(dn) as { restaurants?: Named[] }).restaurants ?? [])[0] : undefined;
    if (first?.id) {
      const date = nextSaturdayIST();
      await step("dineout", "get_available_slots", { restaurantId: first.id, date, latitude: lat, longitude: lng }, {
        note: (r) => {
          const d = dataOf(r) as {
            slots?: Array<{ displayTime: string; dateStr?: string; availableInventory: number; isFree?: boolean }>;
            guestCount?: number;
          };
          const slots = d.slots ?? [];
          return {
            restaurant: first.name,
            date,
            slotCount: slots.length,
            eveningSlots: slots
              .filter((s) => /\b(7|8|9):\d\d\s*pm/i.test(s.displayTime))
              .slice(0, 8)
              .map((s) => `${s.dateStr ?? ""} ${s.displayTime} inv=${s.availableInventory}${s.isFree ? " free" : ""}`.trim()),
            guestCountInResponse: d.guestCount,
          };
        },
      });
    }
  } else {
    console.log("\nSkipped Dineout: no coordinates. Set SMOKE_LAT and SMOKE_LNG for your campus area.");
  }

  await writeFile(path.join(OUT, "_summary.json"), JSON.stringify({ ranAt: new Date().toISOString(), steps: summary }, null, 2) + "\n");
  console.log(`\nSaved samples to docs/mcp-samples/ (${summary.filter((s) => s.ok).length}/${summary.length} calls ok).`);
  await closeAll();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

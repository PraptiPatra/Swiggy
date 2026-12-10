/**
 * Bundle schema, validation and money maths. Pure code with no I/O, so it can be
 * unit-tested. The LLM proposes items; everything here (totals, per-head cost,
 * budget checks, ID provenance) is deterministic.
 */
import { z } from "zod";
import type { NewBundle, Service } from "./db";

export const BUNDLE_STYLES = {
  chill_dineout: "Chill Dineout",
  hostel_party: "Hostel party",
  big_night: "Big night",
} as const;
export type BundleStyle = keyof typeof BUNDLE_STYLES;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What the copilot submits. Mirrors SUBMIT_BUNDLES_TOOL's JSON schema. */
export const SubmittedItem = z.object({
  service: z.enum(["food", "instamart", "dineout", "scenes"]),
  swiggy_ids: z
    .array(z.object({ field: z.string().min(1), value: z.string().min(1) }))
    .min(1, "every item needs at least one Swiggy ID from a tool result"),
  name: z.string().min(1),
  detail: z.string(),
  price_inr: z.number().int().positive(),
  qty: z.number().int().positive(),
  veg: z.boolean(),
  scheduled_at: z.string().regex(HHMM, "scheduled_at must be HH:MM (24h)"),
});
export const SubmittedBundle = z.object({
  style: z.enum(["chill_dineout", "hostel_party", "big_night"]),
  label: z.string().min(1),
  rationale: z.string().min(1),
  items: z.array(SubmittedItem).min(1),
});
export const Submission = z.object({ bundles: z.array(SubmittedBundle).length(3) });
export type Submission = z.infer<typeof Submission>;
export type SubmittedBundle = z.infer<typeof SubmittedBundle>;

/** JSON schema for the strict submit_bundles tool (kept in step with Submission). */
export const SUBMIT_BUNDLES_INPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["bundles"],
  properties: {
    bundles: {
      type: "array",
      description: "Exactly 3 bundles, one per style.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["style", "label", "rationale", "items"],
        properties: {
          style: { type: "string", enum: ["chill_dineout", "hostel_party", "big_night"] },
          label: { type: "string", description: "Short card title, e.g. 'Chill Dineout at Toit'." },
          rationale: { type: "string", description: "One line on why this bundle suits the group." },
          items: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["service", "swiggy_ids", "name", "detail", "price_inr", "qty", "veg", "scheduled_at"],
              properties: {
                service: { type: "string", enum: ["food", "instamart", "dineout", "scenes"] },
                swiggy_ids: {
                  type: "array",
                  description:
                    "Every ID this item needs later for carts or booking, copied exactly from tool results " +
                    "(e.g. restaurantId, itemId, spinId, slotId, eventId).",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["field", "value"],
                    properties: { field: { type: "string" }, value: { type: "string" } },
                  },
                },
                name: { type: "string" },
                detail: { type: "string", description: "Restaurant or pack size, shown under the name." },
                price_inr: { type: "integer", description: "Unit price in whole rupees, from a tool result." },
                qty: { type: "integer" },
                veg: { type: "boolean" },
                scheduled_at: { type: "string", description: "HH:MM, 24h, on the plan date." },
              },
            },
          },
        },
      },
    },
  },
} as const;

/* ------------------------------------------------------------ provenance */

/** Every string and number in a tool result, as strings. IDs must come from here. */
export function collectIds(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (value === null || value === undefined) return into;
  if (typeof value === "string") {
    if (value.length > 0 && value.length <= 200) into.add(value);
  } else if (typeof value === "number" || typeof value === "bigint") {
    into.add(String(value));
  } else if (Array.isArray(value)) {
    for (const v of value) collectIds(v, into);
  } else if (typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) collectIds(v, into);
  }
  return into;
}

/* ----------------------------------------------------------------- maths */

export type PlanFacts = {
  headcount: number;
  budget_per_head: number;
  hasHonoree: boolean;
};

/** People who pay: everyone except the guest of honour. Always at least 1. */
export function payers(p: PlanFacts): number {
  return Math.max(1, p.headcount - (p.hasHonoree ? 1 : 0));
}

export function bundleTotal(items: { price_inr: number; qty: number }[]): number {
  return items.reduce((sum, it) => sum + it.price_inr * it.qty, 0);
}

/** Whole rupees, rounded up so the shares always cover the total. */
export function perHead(total: number, p: PlanFacts): number {
  return Math.ceil(total / payers(p));
}

/** Small slack so a bundle at ₹612 on a ₹600 budget isn't thrown away. */
export const BUDGET_TOLERANCE = 0.05;

/* ------------------------------------------------------------ validation */

export type ValidationResult =
  | { ok: true; bundles: NewBundle[] }
  | { ok: false; errors: string[] };

/**
 * Checks a submission against the brief's rules and returns the bundles to
 * store, with totals computed here rather than by the model.
 */
export function validateSubmission(raw: unknown, plan: PlanFacts, seenIds: Set<string>): ValidationResult {
  const parsed = Submission.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }

  const errors: string[] = [];
  const styles = parsed.data.bundles.map((b) => b.style);
  for (const style of Object.keys(BUNDLE_STYLES) as BundleStyle[]) {
    const n = styles.filter((s) => s === style).length;
    if (n !== 1) errors.push(`Need exactly one "${style}" bundle, got ${n}.`);
  }

  const out: NewBundle[] = [];
  const limit = Math.floor(plan.budget_per_head * (1 + BUDGET_TOLERANCE));

  parsed.data.bundles.forEach((b, bi) => {
    const where = `bundles[${bi}] (${b.style})`;
    const services = new Set<Service>(b.items.map((it) => it.service));

    if (b.style === "hostel_party" && services.has("dineout")) {
      errors.push(`${where}: Hostel party is Food + Instamart only, no Dineout.`);
    }
    if (b.style === "chill_dineout" && !services.has("dineout")) {
      errors.push(`${where}: Chill Dineout needs a Dineout table.`);
    }
    if (b.style === "big_night" && !services.has("scenes") && !services.has("dineout")) {
      errors.push(`${where}: Big night needs a Scenes event or a premium Dineout table.`);
    }

    // The Food cart holds one restaurant at a time (Phase 0 finding).
    const foodRestaurants = new Set(
      b.items
        .filter((it) => it.service === "food")
        .map((it) => it.swiggy_ids.find((x) => x.field === "restaurantId")?.value ?? "?"),
    );
    if (foodRestaurants.size > 1) {
      errors.push(`${where}: Food items come from ${foodRestaurants.size} restaurants; the Food cart holds one.`);
    }

    b.items.forEach((it, ii) => {
      const invented = it.swiggy_ids.filter((x) => !seenIds.has(x.value));
      if (invented.length > 0) {
        errors.push(
          `${where}.items[${ii}] "${it.name}": ${invented
            .map((x) => `${x.field}=${x.value}`)
            .join(", ")} not returned by any tool call this session. Use IDs from tool results only.`,
        );
      }
    });

    const total = bundleTotal(b.items);
    const head = perHead(total, plan);
    if (head > limit) {
      errors.push(
        `${where}: ₹${head}/head is over the ₹${plan.budget_per_head} budget (computed ₹${total} / ${payers(plan)} payers). Pick cheaper items or fewer units.`,
      );
    }

    out.push({
      label: b.label,
      style: b.style,
      rationale: b.rationale,
      total_inr: total,
      per_head_inr: head,
      items: b.items.map((it) => ({
        service: it.service,
        swiggy_ids: Object.fromEntries(it.swiggy_ids.map((x) => [x.field, x.value])),
        name: it.name,
        detail: it.detail,
        price_inr: it.price_inr,
        qty: it.qty,
        veg: it.veg,
        scheduled_at: it.scheduled_at,
        shared_by: "all_except_honoree" as const,
      })),
    });
  });

  // Cards are shown in a fixed order.
  const order = Object.keys(BUNDLE_STYLES);
  out.sort((a, b) => order.indexOf(a.style) - order.indexOf(b.style));

  return errors.length ? { ok: false, errors } : { ok: true, bundles: out };
}

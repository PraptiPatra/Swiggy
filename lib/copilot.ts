/**
 * The copilot: a Claude tool-use loop whose tools are the read-only Swiggy MCP
 * tools Squad Planner needs, proxied server-side and logged to mcp_calls.
 *
 * Claude picks restaurants and items. Code checks every ID against what the
 * tools actually returned, and computes totals and per-head costs itself.
 * Nothing here can order, book or change a cart: lib/mcp.ts refuses those tools.
 */
import Anthropic from "@anthropic-ai/sdk";
import { callTool, listAllTools, type ServerName, type ToolCallResult } from "./mcp";
import { getPlan, getMembersPublic, logMcpCall, replaceBundles, type Plan } from "./db";
import {
  BUNDLE_STYLES,
  SUBMIT_BUNDLES_INPUT_SCHEMA,
  collectIds,
  payers,
  validateSubmission,
  type PlanFacts,
} from "./bundles";

const MODEL = process.env.COPILOT_MODEL ?? "claude-opus-5-5";
const EFFORT = (process.env.COPILOT_EFFORT ?? "medium") as "low" | "medium" | "high";
const MAX_TURNS = 14;
/** Enough of a search or menu response for the model; the full result still feeds ID checks. */
const MAX_RESULT_CHARS = 30_000;

/** Read-only tools the copilot may call while planning. Side-effect tools are never exposed. */
const PLANNING_TOOLS: Record<ServerName, string[]> = {
  food: ["search_restaurants", "search_menu", "get_restaurant_menu"],
  im: ["search_products"],
  dineout: ["search_restaurants_dineout", "get_restaurant_details", "get_available_slots"],
  scenes: ["discover_events", "get_event_details", "list_event_shows"],
};

const SEP = "__";

type ToolIndex = { tools: Anthropic.Beta.BetaTool[]; unavailable: ServerName[] };

// tools/list rarely changes; fetch it once per server process.
const g = globalThis as unknown as { __copilotTools?: Promise<ToolIndex> };

async function loadTools(): Promise<ToolIndex> {
  const tools: Anthropic.Beta.BetaTool[] = [];
  const unavailable: ServerName[] = [];
  await Promise.all(
    (Object.keys(PLANNING_TOOLS) as ServerName[]).map(async (server) => {
      try {
        const live = await listAllTools(server);
        for (const t of live) {
          if (!PLANNING_TOOLS[server].includes(t.name)) continue;
          const schema: Record<string, unknown> = { ...t.inputSchema };
          delete schema.$schema;
          tools.push({
            name: `${server}${SEP}${t.name}`,
            description: `[Swiggy ${server}] ${t.description ?? ""}`.slice(0, 1024),
            input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
          });
        }
      } catch {
        unavailable.push(server);
      }
    }),
  );
  // Deterministic order keeps the prompt cache warm between runs.
  tools.sort((a, b) => a.name.localeCompare(b.name));
  return { tools, unavailable };
}

function planningTools(): Promise<ToolIndex> {
  if (!g.__copilotTools) {
    g.__copilotTools = loadTools();
    g.__copilotTools.catch(() => (g.__copilotTools = undefined));
  }
  return g.__copilotTools;
}

const SUBMIT_TOOL: Anthropic.Beta.BetaTool = {
  name: "submit_bundles",
  description:
    "Submit the final 3 plan bundles. Call this exactly once, after your searches. " +
    "The server checks every ID against tool results and computes totals itself; if it returns errors, fix them and call it again.",
  strict: true,
  input_schema: SUBMIT_BUNDLES_INPUT_SCHEMA as unknown as Anthropic.Beta.BetaTool.InputSchema,
};

const SYSTEM = `You are the planning copilot inside Squad Planner, an app that turns a student group's celebration into one plan on Swiggy.

Your job: search Swiggy through the tools, then call submit_bundles once with exactly 3 costed bundles.

Bundle styles (one of each):
- chill_dineout ("${BUNDLE_STYLES.chill_dineout}"): a Dineout table for the group, plus a cake from a bakery on Swiggy Food and decor from Instamart.
- hostel_party ("${BUNDLE_STYLES.hostel_party}"): no Dineout. Food delivery for the group from ONE restaurant, a cake, and decor and snacks from Instamart. If the cake and the meal can come from the same restaurant, do that; otherwise put snacks on Instamart and keep Food to one restaurant.
- big_night ("${BUNDLE_STYLES.big_night}"): a Scenes event, or a premium Dineout table if Scenes has nothing suitable, plus a cake and decor.

Rules:
- Every ID you submit (restaurantId, itemId, spinId, slotId, eventId and so on) must be copied exactly from a tool result in this conversation. Never invent or guess IDs, names or prices. The server rejects any bundle with an ID it did not see.
- Prices are whole rupees from tool results. For Instamart use the offer price of the variation you pick.
- The Swiggy Food cart holds one restaurant, so each bundle has at most one Food restaurant.
- Dineout is paid at the restaurant. Add it as one item with price_inr = that restaurant's costForTwo / 2 (rounded) and qty = number of diners. Include the restaurantId, and a slotId from get_available_slots when you have one.
- Dineout search needs latitude and longitude. Take them from a tool result (for example the "Location context" line in a Scenes discover_events result, or coordinates returned with a restaurant). Never make up coordinates.
- Respect the vegetarian count: enough veg food for the vegetarians, and prefer an eggless or veg cake when anyone is vegetarian.
- Keep each bundle's cost per paying person within the budget. The server divides the total by the number of payers and rejects bundles over budget.
- Schedule on the plan date with 24h HH:MM times: decor delivered about an hour before the main event, the table or food at the event time, and the cake about 75 minutes after it.
- Work fast: call independent searches in parallel in one turn, and don't over-search. Aim for about 6 to 10 tool calls in total.
- Labels are short card titles. The rationale is one friendly line for students.`;

function briefMessage(plan: Plan, addresses: unknown, honoree: string | null, unavailable: ServerName[]): string {
  const facts: PlanFacts = { headcount: plan.headcount, budget_per_head: plan.budget_per_head, hasHonoree: !!honoree };
  const lines = [
    `Occasion: ${plan.occasion}`,
    `Date: ${plan.date}, main event at ${plan.time}`,
    `Area: ${plan.area}`,
    `Headcount: ${plan.headcount} people (${plan.veg_count} vegetarian)`,
    honoree
      ? `Guest of honour: ${honoree}. They attend but pay nothing, so ${payers(facts)} people pay.`
      : `Everyone pays: ${payers(facts)} payers.`,
    `Budget: ₹${plan.budget_per_head} per paying person, everything included.`,
    ...(plan.vibe ? [`Vibe: ${plan.vibe}`] : []),
    ...(plan.brief ? [`Organiser's note: ${plan.brief}`] : []),
    ...(unavailable.length ? [`Unavailable right now: ${unavailable.join(", ")}. Plan without them.`] : []),
    "",
    "The organiser's saved Swiggy addresses (use the one that matches the area as addressId for Food and Instamart searches):",
    JSON.stringify(addresses),
  ];
  return lines.join("\n");
}

function summarise(r: ToolCallResult): string {
  if (!r.ok) return (r.error ?? "error").slice(0, 160);
  const d = r.data as Record<string, unknown> | undefined;
  if (d && typeof d === "object") {
    for (const v of Object.values(d.data && typeof d.data === "object" ? (d.data as object) : d)) {
      if (Array.isArray(v)) return `${v.length} results`;
    }
  }
  return r.text.split("\n")[0]?.slice(0, 160) ?? "";
}

function toolResultText(r: ToolCallResult): string {
  const body = JSON.stringify({ data: r.data ?? null, summary: r.text });
  if (body.length <= MAX_RESULT_CHARS) return body;
  return `${body.slice(0, MAX_RESULT_CHARS)}\n[truncated: ${body.length - MAX_RESULT_CHARS} more characters. Narrow the search if you need more.]`;
}

export class CopilotError extends Error {}

/**
 * Runs the copilot for one plan and stores its 3 bundles.
 * Throws CopilotError with a user-facing message on failure.
 */
export async function generateBundles(planId: string): Promise<void> {
  const plan = getPlan(planId);
  if (!plan) throw new CopilotError("Plan not found.");
  const honoree = getMembersPublic(planId).find((m) => m.role === "guest_of_honour")?.name ?? null;
  const facts: PlanFacts = { headcount: plan.headcount, budget_per_head: plan.budget_per_head, hasHonoree: !!honoree };

  const seenIds = new Set<string>();
  const call = async (server: ServerName, tool: string, args: Record<string, unknown>) => {
    let r: ToolCallResult;
    try {
      r = await callTool(server, tool, args);
    } catch (e) {
      r = {
        server, tool, args, ok: false, latencyMs: 0, data: undefined, fromEnvelope: false, text: "",
        error: e instanceof Error ? e.message : String(e),
      };
    }
    logMcpCall({ plan_id: planId, server, tool, args, ok: r.ok, latency_ms: r.latencyMs, summary: summarise(r) });
    if (r.ok) collectIds(r.data, seenIds);
    return r;
  };

  // Addresses up front saves the model a round trip.
  const [{ tools, unavailable }, addresses] = await Promise.all([planningTools(), call("food", "get_addresses", {})]);
  if (!addresses.ok) throw new CopilotError(`Couldn't read your Swiggy addresses: ${addresses.error}`);
  if (tools.length === 0) throw new CopilotError("No Swiggy tools are reachable. Check the connection on the home page.");

  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: briefMessage(plan, addresses.data, honoree, unavailable) },
  ];
  let submitAttempts = 0;
  let nudged = false;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      output_config: { effort: EFFORT },
      system: SYSTEM,
      tools: [...tools, SUBMIT_TOOL],
      messages,
    });

    if (response.stop_reason === "refusal") {
      throw new CopilotError("The copilot declined this brief. Try rewording it.");
    }
    messages.push({ role: "assistant", content: response.content });

    const uses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (uses.length === 0) {
      if (nudged) throw new CopilotError("The copilot stopped without submitting bundles.");
      nudged = true;
      messages.push({ role: "user", content: "Call submit_bundles now with your 3 bundles." });
      continue;
    }

    const results = await Promise.all(
      uses.map(async (u): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        if (u.name === SUBMIT_TOOL.name) {
          submitAttempts++;
          const v = validateSubmission(u.input, facts, seenIds);
          if (v.ok) {
            replaceBundles(planId, v.bundles);
            return { type: "tool_result", tool_use_id: u.id, content: "Saved." };
          }
          return {
            type: "tool_result",
            tool_use_id: u.id,
            is_error: true,
            content: `Rejected. Fix these and call submit_bundles again:\n- ${v.errors.join("\n- ")}`,
          };
        }
        const [server, tool] = u.name.split(SEP) as [ServerName, string];
        if (!PLANNING_TOOLS[server]?.includes(tool)) {
          return { type: "tool_result", tool_use_id: u.id, is_error: true, content: `Unknown tool ${u.name}.` };
        }
        const r = await call(server, tool, (u.input ?? {}) as Record<string, unknown>);
        return r.ok
          ? { type: "tool_result", tool_use_id: u.id, content: toolResultText(r) }
          : { type: "tool_result", tool_use_id: u.id, is_error: true, content: r.error ?? "Tool call failed." };
      }),
    );

    const submit = results.find((r, i) => uses[i].name === SUBMIT_TOOL.name);
    if (submit && !submit.is_error) return;
    if (submit?.is_error && submitAttempts >= 2) {
      throw new CopilotError(`The copilot's bundles failed validation twice. Last errors:\n${String(submit.content)}`);
    }
    messages.push({ role: "user", content: results });
  }
  throw new CopilotError("The copilot took too many steps without finishing. Try again.");
}

// One MCP client per Swiggy server (food, im, dineout, scenes) over
// Streamable HTTP, sharing the organiser's OAuth login from mcp-auth.ts.
//
// Rules this file enforces for the whole app:
// - Side-effect tools (orders, bookings, cart changes, address changes, and
//   any tool not on the read-only list) are refused unless the caller passes
//   allowSideEffects. Only the human confirm step may pass it.
// - Side-effect calls are never retried. Read-only calls are retried once,
//   on a fresh session, if the transport fails.
// - Results come from structuredContent. The JSON envelope in the first text
//   block is a fallback that Swiggy documents for Dineout and Scenes.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { SwiggyOAuthProvider } from "./mcp-auth";
import { SERVERS, isReadOnlyTool, type ServerName } from "./mcp-catalog";

export { SERVERS, type ServerName } from "./mcp-catalog";

export class NotLoggedInError extends Error {
  constructor() {
    super("Not logged in to Swiggy. Run `npm run mcp:login` or use Connect Swiggy in the app.");
    this.name = "NotLoggedInError";
  }
}

export class SideEffectBlockedError extends Error {
  constructor(server: ServerName, tool: string) {
    super(`${server}.${tool} has side effects and needs a human confirm (allowSideEffects).`);
    this.name = "SideEffectBlockedError";
  }
}

// Survive Next.js hot reloads in dev: keep the sessions on globalThis.
const cache = globalThis as typeof globalThis & {
  __swiggyClients?: Map<ServerName, Promise<Client>>;
};
const clients: Map<ServerName, Promise<Client>> = (cache.__swiggyClients ??= new Map());

async function connect(server: ServerName): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(SERVERS[server]), {
    authProvider: new SwiggyOAuthProvider(),
  });
  const client = new Client({ name: "squad-planner", version: "0.1.0" });
  try {
    await client.connect(transport);
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new NotLoggedInError();
    throw error;
  }
  client.onclose = () => clients.delete(server);
  return client;
}

export function getClient(server: ServerName): Promise<Client> {
  let client = clients.get(server);
  if (!client) {
    client = connect(server);
    client.catch(() => clients.delete(server));
    clients.set(server, client);
  }
  return client;
}

async function dropClient(server: ServerName) {
  const client = clients.get(server);
  clients.delete(server);
  await client?.then((c) => c.close()).catch(() => {});
}

export async function closeAll() {
  await Promise.all([...clients.keys()].map(dropClient));
}

export async function listTools(server: ServerName): Promise<Tool[]> {
  const client = await getClient(server);
  const tools: Tool[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

export type ToolCallOutcome = {
  server: ServerName;
  tool: string;
  ok: boolean;
  /** Machine-readable data, or undefined when the call failed. */
  data: unknown;
  /** Where data came from. */
  source: "structuredContent" | "envelope" | "none";
  /** The human-readable text block, for display only. Never parse it. */
  text?: string;
  /** Fields next to `data` in the envelope, e.g. Scenes' resolved latitude/longitude. */
  envelopeExtras?: Record<string, unknown>;
  error?: string;
  latencyMs: number;
};

export type CallOptions = {
  /** Only the human confirm step sets this. */
  allowSideEffects?: boolean;
};

export async function callTool(
  server: ServerName,
  tool: string,
  args: Record<string, unknown> = {},
  options: CallOptions = {},
): Promise<ToolCallOutcome> {
  const readOnly = isReadOnlyTool(server, tool);
  if (!readOnly && !options.allowSideEffects) throw new SideEffectBlockedError(server, tool);

  const started = performance.now();
  let result: CallToolResult;
  try {
    result = await invoke(server, tool, args);
  } catch (error) {
    if (error instanceof NotLoggedInError || !readOnly) throw error;
    // A dropped or expired session: one retry on a fresh one, read-only tools only.
    await dropClient(server);
    result = await invoke(server, tool, args);
  }
  return { server, tool, ...readToolData(result), latencyMs: Math.round(performance.now() - started) };
}

async function invoke(server: ServerName, tool: string, args: Record<string, unknown>) {
  const client = await getClient(server);
  try {
    return (await client.callTool({ name: tool, arguments: args })) as CallToolResult;
  } catch (error) {
    if (error instanceof UnauthorizedError) throw new NotLoggedInError();
    throw error;
  }
}

/**
 * Swiggy's documented reading rule (docs/build/read-tool-results): prefer
 * structuredContent; when it's missing or empty, the first text block is a
 * JSON envelope { success, data, message, ...extras }. Anything else in the
 * text block is a prose summary and is never parsed.
 */
export function readToolData(
  result: CallToolResult,
): Omit<ToolCallOutcome, "server" | "tool" | "latencyMs"> {
  const structured = result.structuredContent as Record<string, unknown> | undefined;
  const block = result.content?.find((b) => b.type === "text");
  const text = block?.type === "text" ? block.text : undefined;

  let envelope: Record<string, unknown> | undefined;
  if (text?.trimStart().startsWith("{")) {
    try {
      envelope = JSON.parse(text);
    } catch {
      // A prose summary that happens to start with "{". Not machine-readable.
    }
  }

  const failed = (p?: Record<string, unknown>) => p?.success === false && p?.error != null;
  if (result.isError || failed(structured) || failed(envelope)) {
    const err = (structured?.error ?? envelope?.error) as { message?: string } | string | undefined;
    const message = typeof err === "string" ? err : (err?.message ?? text ?? "Tool call failed");
    return { ok: false, data: undefined, source: "none", text, error: message };
  }

  if (structured && Object.keys(structured).length > 0) {
    return { ok: true, data: structured, source: "structuredContent", text };
  }

  if (envelope && typeof envelope === "object") {
    const { data, ...extras } = envelope;
    delete extras.success;
    delete extras.message;
    const merged =
      data && typeof data === "object" && !Array.isArray(data) ? { ...extras, ...data } : (data ?? extras);
    return { ok: true, data: merged, source: "envelope", text, envelopeExtras: extras };
  }

  return { ok: false, data: undefined, source: "none", text, error: "No machine-readable payload" };
}

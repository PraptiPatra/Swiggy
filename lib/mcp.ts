/**
 * Swiggy MCP client: one MCP session per server (food, im, dineout, scenes),
 * all authorised by a single OAuth 2.1 + PKCE login.
 *
 * - Server-side only. Never import this from a client component: tokens live in
 *   .data/swiggy-oauth.json (gitignored) and never reach a browser.
 * - Swiggy issues a user-level token for the resource https://mcp.swiggy.com,
 *   so one login covers all four servers.
 * - Tools with side effects (orders, bookings, cart clearing, address changes)
 *   are blocked unless the caller passes { allowSideEffects: true }. Phase 0
 *   never does.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { auth, UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const SERVERS = {
  food: "https://mcp.swiggy.com/food",
  im: "https://mcp.swiggy.com/im",
  dineout: "https://mcp.swiggy.com/dineout",
  scenes: "https://mcp.swiggy.com/scenes",
} as const;
export type ServerName = keyof typeof SERVERS;
export const SERVER_NAMES = Object.keys(SERVERS) as ServerName[];

export const REDIRECT_URL =
  process.env.SWIGGY_REDIRECT_URL ?? "http://localhost:3000/api/mcp/callback";

const STORE_PATH =
  process.env.SWIGGY_OAUTH_STORE ?? path.join(process.cwd(), ".data", "swiggy-oauth.json");

/**
 * Tools that order, book, pay, clear a cart or change addresses. Names come from
 * Swiggy's published reference. Calling any of them needs an explicit opt-in,
 * which only the confirm screen (Phase 3) will pass after a human tap.
 */
export const SIDE_EFFECT_TOOLS = new Set([
  // Food
  "place_food_order", "flush_food_cart", "update_food_cart", "apply_food_coupon",
  "create_address", "delete_address", "confirm_order",
  // Instamart
  "checkout", "clear_cart", "update_cart",
  // Dineout
  "book_table", "create_cart",
  // Scenes
  "create_event_cart", "place_event_order",
]);

/* ------------------------------------------------------------------ store */

type Store = {
  client?: OAuthClientInformationMixed;
  tokens?: OAuthTokens & { obtained_at?: number };
  codeVerifier?: string;
  state?: string;
};

async function readStore(): Promise<Store> {
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ STORE_PATH, "utf8")) as Store;
  } catch {
    return {};
  }
}

async function patchStore(patch: Partial<Store>): Promise<void> {
  const next = { ...(await readStore()), ...patch };
  await mkdir(/*turbopackIgnore: true*/ path.dirname(STORE_PATH), { recursive: true });
  const tmp = `${STORE_PATH}.${process.pid}.tmp`;
  await writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  await rename(/*turbopackIgnore: true*/ tmp, STORE_PATH);
}

/* --------------------------------------------------------------- provider */

/**
 * File-backed OAuthClientProvider. The SDK drives discovery, dynamic client
 * registration, PKCE, token exchange and refresh; we only persist the results.
 */
class SwiggyOAuthProvider implements OAuthClientProvider {
  /** Set when the SDK wants the user to log in; read by startLogin(). */
  pendingAuthorizationUrl: URL | undefined;

  get redirectUrl() {
    return REDIRECT_URL;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Squad Planner (localhost prototype)",
      redirect_uris: [REDIRECT_URL],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp:tools",
    };
  }

  async state() {
    const state = randomBytes(16).toString("base64url");
    await patchStore({ state });
    return state;
  }

  async clientInformation() {
    return (await readStore()).client;
  }

  async saveClientInformation(client: OAuthClientInformationMixed) {
    await patchStore({ client });
  }

  async tokens() {
    return (await readStore()).tokens;
  }

  async saveTokens(tokens: OAuthTokens) {
    await patchStore({ tokens: { ...tokens, obtained_at: Date.now() } });
  }

  redirectToAuthorization(authorizationUrl: URL) {
    this.pendingAuthorizationUrl = authorizationUrl;
  }

  async saveCodeVerifier(codeVerifier: string) {
    await patchStore({ codeVerifier });
  }

  async codeVerifier() {
    const v = (await readStore()).codeVerifier;
    if (!v) throw new Error("No PKCE code verifier stored; start the login again.");
    return v;
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    if (scope === "all") await patchStore({ client: undefined, tokens: undefined, codeVerifier: undefined });
    if (scope === "client") await patchStore({ client: undefined });
    if (scope === "tokens") await patchStore({ tokens: undefined });
    if (scope === "verifier") await patchStore({ codeVerifier: undefined });
  }
}

const provider = new SwiggyOAuthProvider();

/* ------------------------------------------------------------------ login */

export class NotLoggedInError extends Error {
  constructor() {
    super("Not logged in to Swiggy. Run `npm run mcp:login` or open http://localhost:3000/api/mcp/login.");
  }
}

/** Starts the OAuth flow. Returns the Swiggy login URL, or null if already logged in. */
export async function startLogin(): Promise<URL | null> {
  provider.pendingAuthorizationUrl = undefined;
  const result = await auth(provider, { serverUrl: SERVERS.food, scope: "mcp:tools" });
  if (result === "AUTHORIZED") return null;
  if (!provider.pendingAuthorizationUrl) throw new Error("OAuth flow did not produce a login URL.");
  return provider.pendingAuthorizationUrl;
}

/** Finishes the OAuth flow with the code and state from the redirect. */
export async function finishLogin(code: string, state: string | null): Promise<void> {
  const stored = (await readStore()).state;
  if (!stored || state !== stored) throw new Error("OAuth state mismatch; start the login again.");
  await auth(provider, { serverUrl: SERVERS.food, authorizationCode: code });
  await patchStore({ state: undefined, codeVerifier: undefined });
  await closeAll();
}

export async function isLoggedIn(): Promise<boolean> {
  return Boolean((await readStore()).tokens?.access_token);
}

export async function logout(): Promise<void> {
  await closeAll();
  await patchStore({ tokens: undefined, codeVerifier: undefined, state: undefined });
}

/* ---------------------------------------------------------------- clients */

// Survive Next.js dev hot reloads.
const g = globalThis as unknown as { __swiggyClients?: Map<ServerName, Promise<Client>> };
const clients = (g.__swiggyClients ??= new Map());

export async function getClient(server: ServerName): Promise<Client> {
  let pending = clients.get(server);
  if (!pending) {
    pending = (async () => {
      if (!(await isLoggedIn())) throw new NotLoggedInError();
      const transport = new StreamableHTTPClientTransport(new URL(SERVERS[server]), {
        authProvider: provider,
      });
      const client = new Client({ name: "squad-planner", version: "0.1.0" });
      try {
        await client.connect(transport);
      } catch (err) {
        if (err instanceof UnauthorizedError) throw new NotLoggedInError();
        throw err;
      }
      return client;
    })();
    clients.set(server, pending);
    pending.catch(() => clients.delete(server));
  }
  return pending;
}

export async function closeAll(): Promise<void> {
  const all = [...clients.values()];
  clients.clear();
  await Promise.allSettled(all.map(async (p) => (await p).close()));
}

/* ------------------------------------------------------------------ tools */

export async function listAllTools(server: ServerName) {
  const client = await getClient(server);
  const tools = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

export type ToolCallResult = {
  server: ServerName;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  latencyMs: number;
  /** Machine-readable payload: structuredContent, or the JSON envelope when a server omits it. */
  data: unknown;
  /** True when data came from the content-text envelope instead of structuredContent. */
  fromEnvelope: boolean;
  /** Human-readable summary from `content`. Never parse this as JSON. */
  text: string;
  error?: string;
};

export type CallLogger = (r: ToolCallResult) => void | Promise<void>;
let logger: CallLogger | undefined;
/** Phase 1 points this at the mcp_calls table. */
export function setCallLogger(fn: CallLogger | undefined) {
  logger = fn;
}

export async function callTool(
  server: ServerName,
  tool: string,
  args: Record<string, unknown> = {},
  opts: { allowSideEffects?: boolean } = {},
): Promise<ToolCallResult> {
  if (SIDE_EFFECT_TOOLS.has(tool) && !opts.allowSideEffects) {
    throw new Error(`Refusing to call ${server}.${tool}: it has side effects and needs an explicit human confirm.`);
  }
  const started = Date.now();
  let result: ToolCallResult;
  try {
    const client = await getClient(server);
    const res = await client.callTool({ name: tool, arguments: args });
    const text = Array.isArray(res.content)
      ? res.content
          .filter((c): c is { type: "text"; text: string } => c?.type === "text")
          .map((c) => c.text)
          .join("\n")
      : "";
    let data: unknown = res.structuredContent;
    let fromEnvelope = false;
    // Swiggy docs: Dineout/Scenes can omit structuredContent and send the
    // { success, data } envelope as the first text block instead.
    if ((data === undefined || data === null) && !res.isError) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && "success" in parsed) {
          data = parsed;
          fromEnvelope = true;
        }
      } catch {
        /* plain text summary, no envelope */
      }
    }
    const envelopeFailed =
      data && typeof data === "object" && (data as { success?: boolean }).success === false;
    result = {
      server, tool, args,
      ok: !res.isError && !envelopeFailed,
      latencyMs: Date.now() - started,
      data, fromEnvelope, text,
      error: res.isError || envelopeFailed ? text || JSON.stringify(data) : undefined,
    };
  } catch (err) {
    result = {
      server, tool, args, ok: false,
      latencyMs: Date.now() - started,
      data: undefined, fromEnvelope: false, text: "",
      error: err instanceof Error ? err.message : String(err),
    };
    await logger?.(result);
    throw err;
  }
  await logger?.(result);
  return result;
}

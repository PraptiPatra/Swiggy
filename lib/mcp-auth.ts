// Swiggy MCP OAuth 2.1 + PKCE, for the organiser's account only.
//
// The MCP SDK runs discovery, dynamic client registration, PKCE and token
// refresh. This file gives it somewhere to keep state: a JSON file under
// .data/ (gitignored, mode 600). Tokens never leave the server: no route
// returns them, and nothing logs them.
//
// One login covers all four servers: they share the protected resource
// https://mcp.swiggy.com and its auth server https://mcp.swiggy.com/auth.

import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  auth,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";

export const REDIRECT_URL =
  process.env.SWIGGY_REDIRECT_URL ?? "http://localhost:3000/api/mcp/callback";

// Any of the four server URLs works for discovery; they share one resource.
const DISCOVERY_SERVER_URL = "https://mcp.swiggy.com/food";
const SCOPE = "mcp:tools mcp:resources mcp:prompts";

const DATA_DIR = process.env.SQUAD_DATA_DIR ?? path.join(process.cwd(), ".data");
const STORE_FILE = path.join(DATA_DIR, "swiggy-oauth.json");

type Store = {
  client?: OAuthClientInformationMixed;
  /** The redirect the stored client was registered with. */
  clientRedirectUrl?: string;
  tokens?: OAuthTokens;
  tokensSavedAt?: number;
  codeVerifier?: string;
  state?: string;
  discovery?: OAuthDiscoveryState;
};

async function readStore(): Promise<Store> {
  try {
    return JSON.parse(await readFile(STORE_FILE, "utf8")) as Store;
  } catch {
    return {};
  }
}

async function updateStore(patch: Partial<Store>): Promise<void> {
  const next = { ...(await readStore()), ...patch };
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(STORE_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
}

export class SwiggyOAuthProvider implements OAuthClientProvider {
  /** Set when the SDK wants the user sent to Swiggy's phone + OTP page. */
  authorizationUrl?: URL;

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
      scope: SCOPE,
    };
  }

  async state() {
    const state = randomBytes(16).toString("base64url");
    await updateStore({ state });
    return state;
  }

  async clientInformation() {
    const store = await readStore();
    // A client registered for another redirect can't finish a login here.
    if (store.clientRedirectUrl !== REDIRECT_URL) return undefined;
    return store.client;
  }

  async saveClientInformation(client: OAuthClientInformationMixed) {
    await updateStore({ client, clientRedirectUrl: REDIRECT_URL });
  }

  async tokens() {
    return (await readStore()).tokens;
  }

  async saveTokens(tokens: OAuthTokens) {
    await updateStore({ tokens, tokensSavedAt: Date.now() });
  }

  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }

  async saveCodeVerifier(codeVerifier: string) {
    await updateStore({ codeVerifier });
  }

  async codeVerifier() {
    const { codeVerifier } = await readStore();
    if (!codeVerifier) throw new Error("No PKCE verifier saved. Start the login again.");
    return codeVerifier;
  }

  async saveDiscoveryState(discovery: OAuthDiscoveryState) {
    await updateStore({ discovery });
  }

  async discoveryState() {
    return (await readStore()).discovery;
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    if (scope === "all") return updateStore({ client: undefined, clientRedirectUrl: undefined, tokens: undefined, codeVerifier: undefined, discovery: undefined });
    if (scope === "client") return updateStore({ client: undefined, clientRedirectUrl: undefined });
    if (scope === "tokens") return updateStore({ tokens: undefined, tokensSavedAt: undefined });
    if (scope === "verifier") return updateStore({ codeVerifier: undefined });
    return updateStore({ discovery: undefined });
  }
}

/**
 * Start a fresh login. Returns the Swiggy URL to open in a browser
 * (phone number + OTP). Any old tokens are dropped first.
 */
export async function beginLogin(): Promise<string> {
  await updateStore({ tokens: undefined, tokensSavedAt: undefined, codeVerifier: undefined, state: undefined });
  const provider = new SwiggyOAuthProvider();
  const result = await auth(provider, { serverUrl: DISCOVERY_SERVER_URL, scope: SCOPE });
  if (result !== "REDIRECT" || !provider.authorizationUrl) {
    throw new Error(`Expected a redirect to Swiggy's login page, got ${result}.`);
  }
  return provider.authorizationUrl.toString();
}

/** Finish the login with the code and state from the redirect. */
export async function completeLogin(code: string, state: string | null): Promise<void> {
  const store = await readStore();
  if (!store.state || state !== store.state) {
    throw new Error("Login state doesn't match. Start the login again.");
  }
  const provider = new SwiggyOAuthProvider();
  const result = await auth(provider, {
    serverUrl: DISCOVERY_SERVER_URL,
    authorizationCode: code,
    scope: SCOPE,
  });
  if (result !== "AUTHORIZED") throw new Error(`Token exchange didn't finish: ${result}.`);
  await updateStore({ state: undefined, codeVerifier: undefined });
}

export async function logout(): Promise<void> {
  await rm(STORE_FILE, { force: true });
}

export type AuthStatus = {
  loggedIn: boolean;
  /** Approximate: when the current access token expires (ms epoch). */
  expiresAt?: number;
  canRefresh: boolean;
  redirectUrl: string;
};

export async function getAuthStatus(): Promise<AuthStatus> {
  const { tokens, tokensSavedAt } = await readStore();
  return {
    loggedIn: Boolean(tokens?.access_token),
    expiresAt:
      tokens?.expires_in && tokensSavedAt ? tokensSavedAt + tokens.expires_in * 1000 : undefined,
    canRefresh: Boolean(tokens?.refresh_token),
    redirectUrl: REDIRECT_URL,
  };
}

// Log in to Swiggy MCP from the command line: phone number + OTP in your
// browser. Listens on the redirect URL (localhost:3000 by default), so stop
// `npm run dev` first, or use Connect Swiggy in the app instead.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { REDIRECT_URL, beginLogin, completeLogin, getAuthStatus } from "../lib/mcp-auth";

const redirect = new URL(REDIRECT_URL);
const TIMEOUT_MS = 5 * 60 * 1000;

function openBrowser(url: string) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    // No browser here: the URL is printed below.
  }
}

function page(title: string, body: string) {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;padding:3rem;max-width:32rem"><h1>${title}</h1><p>${body}</p></body>`;
}

async function main() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", redirect.origin);
    if (url.pathname !== redirect.pathname) {
      res.writeHead(404).end();
      return;
    }
    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    try {
      if (error) throw new Error(`Swiggy returned ${error}: ${url.searchParams.get("error_description") ?? ""}`);
      if (!code) throw new Error("No authorization code in the redirect.");
      await completeLogin(code, url.searchParams.get("state"));
      res.writeHead(200, { "content-type": "text/html" }).end(page("Connected to Swiggy", "You can close this tab."));
      const status = await getAuthStatus();
      const expires = status.expiresAt ? new Date(status.expiresAt).toLocaleString() : "unknown";
      console.log(`\nLogged in. Token saved to .data/swiggy-oauth.json (expires ${expires}).`);
      server.close();
      process.exit(0);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      res.writeHead(400, { "content-type": "text/html" }).end(page("Login failed", message));
      console.error(`\nLogin failed: ${message}`);
      server.close();
      process.exit(1);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) =>
      reject(e.code === "EADDRINUSE" ? new Error(`Port ${redirect.port} is busy. Stop \`npm run dev\` and try again.`) : e),
    );
    server.listen(Number(redirect.port || 80), redirect.hostname, resolve);
  });

  const authorizationUrl = await beginLogin();
  console.log("Opening Swiggy's login page. If it doesn't open, paste this into your browser:\n");
  console.log(authorizationUrl + "\n");
  console.log(`Waiting for the redirect to ${REDIRECT_URL} ...`);
  openBrowser(authorizationUrl);

  setTimeout(() => {
    console.error("\nTimed out after 5 minutes. Run `npm run mcp:login` again.");
    process.exit(1);
  }, TIMEOUT_MS).unref();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

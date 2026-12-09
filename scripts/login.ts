/**
 * npm run mcp:login
 * Logs in to Swiggy MCP (phone + OTP in your browser) and stores the token in
 * .data/swiggy-oauth.json. Listens on the redirect URL's port (default 3000),
 * so stop `npm run dev` first, or use http://localhost:3000/api/mcp/login instead.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import {
  REDIRECT_URL, SERVER_NAMES, closeAll, finishLogin, listAllTools, startLogin,
} from "../lib/mcp";

function openBrowser(url: string) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    /* printing the URL is enough */
  }
}

async function verify() {
  for (const s of SERVER_NAMES) {
    try {
      const tools = await listAllTools(s);
      console.log(`  ✓ ${s.padEnd(8)} ${tools.length} tools`);
    } catch (e) {
      console.log(`  ✗ ${s.padEnd(8)} ${(e as Error).message}`);
    }
  }
  await closeAll();
}

async function main() {
  const loginUrl = await startLogin();
  if (!loginUrl) {
    console.log("Already logged in. Checking each server:");
    await verify();
    return;
  }

  const redirect = new URL(REDIRECT_URL);
  await new Promise<void>((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", redirect.origin);
      if (url.pathname !== redirect.pathname) {
        res.writeHead(404).end();
        return;
      }
      const code = url.searchParams.get("code");
      const err = url.searchParams.get("error");
      try {
        if (!code) throw new Error(err ?? "No code in redirect");
        await finishLogin(code, url.searchParams.get("state"));
        res.writeHead(200, { "content-type": "text/html" })
          .end("<h1>Logged in to Swiggy.</h1><p>You can close this tab and go back to the terminal.</p>");
        server.close();
        resolve();
      } catch (e) {
        res.writeHead(400, { "content-type": "text/plain" }).end(`Login failed: ${(e as Error).message}`);
        server.close();
        reject(e);
      }
    });
    server.on("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE") {
        reject(new Error(`Port ${redirect.port} is busy (is \`npm run dev\` running?). Open http://localhost:${redirect.port}/api/mcp/login in your browser instead.`));
      } else reject(e);
    });
    server.listen(Number(redirect.port || 80), "127.0.0.1", () => {
      console.log("Open this URL and log in with your Swiggy phone number + OTP:\n");
      console.log(`  ${loginUrl.toString()}\n`);
      console.log(`Waiting for the redirect to ${REDIRECT_URL} ...`);
      openBrowser(loginUrl.toString());
    });
  });

  console.log("\nLogged in. Checking each server:");
  await verify();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

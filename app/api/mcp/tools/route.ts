import { connection } from "next/server";
import { listTools, NotLoggedInError } from "@/lib/mcp";
import { DOCUMENTED_TOOLS, SERVER_NAMES } from "@/lib/mcp-catalog";

// Live tools/list on every server, for the Phase 0 status page.
export async function GET() {
  await connection();
  const servers = await Promise.all(
    SERVER_NAMES.map(async (server) => {
      const started = performance.now();
      try {
        const tools = await listTools(server);
        return {
          server,
          ok: true,
          count: tools.length,
          documented: DOCUMENTED_TOOLS[server].length,
          tools: tools.map((t) => t.name).sort(),
          latencyMs: Math.round(performance.now() - started),
        };
      } catch (e) {
        if (e instanceof NotLoggedInError) throw e;
        return { server, ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  ).catch((e: unknown) => (e instanceof NotLoggedInError ? null : Promise.reject(e)));

  if (!servers) return Response.json({ error: "not_logged_in" }, { status: 401 });
  return Response.json({ servers });
}

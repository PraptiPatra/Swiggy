import { SERVER_NAMES, isLoggedIn, listAllTools } from "@/lib/mcp";


/** GET /api/mcp/status → login state and tool count per server. Never returns tokens. */
export async function GET() {
  if (!(await isLoggedIn())) return Response.json({ loggedIn: false, servers: {} });
  const entries = await Promise.all(
    SERVER_NAMES.map(async (s) => {
      try {
        return [s, { ok: true, tools: (await listAllTools(s)).length }] as const;
      } catch (e) {
        return [s, { ok: false, error: (e as Error).message }] as const;
      }
    }),
  );
  return Response.json({ loggedIn: true, servers: Object.fromEntries(entries) });
}

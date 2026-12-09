import type { NextRequest } from "next/server";
import { getMcpCalls, getPlan, resetStaleRuns } from "@/lib/db";

/** GET /api/plans/:id/status?after=<call id> → bundle run state plus new MCP calls. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/plans/[id]/status">) {
  const { id } = await ctx.params;
  resetStaleRuns();
  const plan = getPlan(id);
  if (!plan) return Response.json({ error: "Plan not found." }, { status: 404 });
  const after = Number(req.nextUrl.searchParams.get("after") ?? 0) || 0;
  return Response.json({
    bundles_status: plan.bundles_status,
    bundles_error: plan.bundles_error,
    bundles_ms: plan.bundles_ms,
    calls: getMcpCalls(id, after),
  });
}

import { after, type NextRequest } from "next/server";
import { claimBundleRun, finishBundleRun, getPlan } from "@/lib/db";
import { CopilotError, generateBundles } from "@/lib/copilot";
import Anthropic from "@anthropic-ai/sdk";
import { NotLoggedInError } from "@/lib/mcp";

/**
 * POST /api/plans/:id/bundles → starts the copilot in the background and
 * returns at once. The page polls /api/plans/:id/status for progress.
 */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/plans/[id]/bundles">) {
  const { id } = await ctx.params;
  if (!getPlan(id)) return Response.json({ error: "Plan not found." }, { status: 404 });
  if (!claimBundleRun(id)) return Response.json({ status: "running" }, { status: 202 });

  after(async () => {
    const started = Date.now();
    try {
      await generateBundles(id);
      finishBundleRun(id, { ok: true, ms: Date.now() - started });
    } catch (e) {
      const error =
        e instanceof CopilotError || e instanceof NotLoggedInError
          ? e.message
          : e instanceof Anthropic.AuthenticationError
            ? "No Claude credentials. Set ANTHROPIC_API_KEY in .env.local (or run `ant auth login`), then restart the app."
            : e instanceof Anthropic.RateLimitError
              ? "Claude is rate-limiting this key. Wait a minute and try again."
              : e instanceof Anthropic.APIError
                ? `Claude API error ${e.status ?? ""}: ${e.message}`
                : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
      console.error("[copilot]", id, e);
      finishBundleRun(id, { ok: false, error, ms: Date.now() - started });
    }
  });
  return Response.json({ status: "running" }, { status: 202 });
}

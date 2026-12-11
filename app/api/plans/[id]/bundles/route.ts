import { after, type NextRequest } from "next/server";
import { claimBundleRun, finishBundleRun, getPlan } from "@/lib/db";
import { CopilotError, generateBundles } from "@/lib/copilot";
import { ApiError } from "@google/genai";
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
          : e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 403) && /api key/i.test(e.message)
            ? "Gemini rejected the API key. Check GEMINI_API_KEY in .env.local, then restart the app."
            : e instanceof ApiError && e.status === 429
              ? "Gemini is rate-limiting this key (free tier limits). Wait a minute and try again."
              : e instanceof ApiError
                ? `Gemini API error ${e.status}: ${e.message}`
                : `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
      console.error("[copilot]", id, e);
      finishBundleRun(id, { ok: false, error, ms: Date.now() - started });
    }
  });
  return Response.json({ status: "running" }, { status: 202 });
}

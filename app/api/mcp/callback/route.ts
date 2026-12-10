import type { NextRequest } from "next/server";
import { completeLogin } from "@/lib/mcp-auth";

// Swiggy redirects here after the OTP. Exchanges the code for tokens, which
// stay server-side in .data/, then returns to the home page.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const home = new URL("/", request.nextUrl.origin);
  try {
    const error = params.get("error");
    if (error) throw new Error(`Swiggy returned ${error}`);
    const code = params.get("code");
    if (!code) throw new Error("No authorization code in the redirect");
    await completeLogin(code, params.get("state"));
    home.searchParams.set("connected", "1");
  } catch (e) {
    home.searchParams.set("error", e instanceof Error ? e.message : String(e));
  }
  return Response.redirect(home, 302);
}

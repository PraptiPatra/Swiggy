import { NextResponse, type NextRequest } from "next/server";
import { finishLogin } from "@/lib/mcp";


/** GET /api/mcp/callback?code=…&state=… → exchanges the code, stores tokens server-side. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!code) {
    const error = request.nextUrl.searchParams.get("error") ?? "missing_code";
    return NextResponse.redirect(new URL(`/?login=error&reason=${encodeURIComponent(error)}`, request.url));
  }
  try {
    await finishLogin(code, state);
    return NextResponse.redirect(new URL("/?login=ok", request.url));
  } catch (e) {
    const reason = e instanceof Error ? e.message : "login_failed";
    return NextResponse.redirect(new URL(`/?login=error&reason=${encodeURIComponent(reason)}`, request.url));
  }
}

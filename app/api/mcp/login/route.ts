import { NextResponse, type NextRequest } from "next/server";
import { startLogin } from "@/lib/mcp";


/** GET /api/mcp/login → redirects to Swiggy's phone + OTP login. */
export async function GET(request: NextRequest) {
  const url = await startLogin();
  return NextResponse.redirect(url ?? new URL("/?login=already", request.url));
}

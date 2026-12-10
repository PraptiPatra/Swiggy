import { beginLogin } from "@/lib/mcp-auth";

// Sends the organiser to Swiggy's phone + OTP page.
export async function GET() {
  try {
    return Response.redirect(await beginLogin(), 302);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message }, { status: 502 });
  }
}

import { connection } from "next/server";
import { getAuthStatus } from "@/lib/mcp-auth";

// Whether the organiser is connected. Never returns the token itself.
export async function GET() {
  await connection();
  return Response.json(await getAuthStatus());
}

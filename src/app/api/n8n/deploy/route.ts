/**
 * /api/n8n/deploy — REMOVED (410).
 *
 * This route used to accept an n8n instance URL + API key with no auth and
 * no SSRF guard, and reported fake "SYNC_READY" success when the real push
 * failed. Deploy is consolidated into the canonical POST /api/n8n/push,
 * which requires auth, SSRF-guards the instance URL, and verifies the
 * created workflow by fetching it back. Save the connection first via
 * POST /api/connections (Settings → Connections).
 */
import { NextResponse } from "next/server";
import {
  requireSessionUserId,
  unauthorized,
} from "@/lib/connections/route-helpers";

export const runtime = "nodejs";

async function gone() {
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();
  return NextResponse.json(
    {
      error:
        "/api/n8n/deploy is removed. Deploy via POST /api/n8n/push — it uses your saved " +
        "n8n connection from Settings → Connections (POST /api/connections) and verifies the deploy.",
    },
    { status: 410 }
  );
}

export const GET = gone;
export const POST = gone;
export const PUT = gone;
export const PATCH = gone;
export const DELETE = gone;

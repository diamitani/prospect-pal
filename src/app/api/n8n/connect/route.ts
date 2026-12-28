/**
 * /api/n8n/connect — REMOVED (410).
 *
 * This route used to accept an n8n instance URL + API key with no auth and
 * no SSRF guard, and could deploy/activate workflows. It is consolidated:
 *   - Save/test a connection:  POST /api/connections, POST /api/connections/test
 *   - Deploy a workflow:       POST /api/n8n/push (uses the saved connection)
 * Auth is still required here so unauthenticated callers get 401, and
 * signed-in callers get an honest pointer instead of a silent failure.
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
        "/api/n8n/connect is removed. Save your n8n connection via POST /api/connections " +
        "(Settings → Connections), test it via POST /api/connections/test, and deploy " +
        "workflows via POST /api/n8n/push.",
    },
    { status: 410 }
  );
}

export const GET = gone;
export const POST = gone;
export const PUT = gone;
export const PATCH = gone;
export const DELETE = gone;

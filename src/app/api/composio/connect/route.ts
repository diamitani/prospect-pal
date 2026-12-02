/**
 * POST /api/composio/connect
 * Two modes:
 *  - { entity, app }   (signed-out wizard): hosted connect link for that entity.
 *  - { appId }         (signed-in session): link for the session user, SettingsView shape.
 * Uses the Composio v3 REST API. When Composio has no managed auth for the
 * app, returns setupFallback so the UI shows plain setup instructions.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-supabase";
import { COMPOSIO_APPS, isComposioConfigured } from "@/lib/composio";
import { createConnectLinkV3 } from "@/lib/composio-v3";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isComposioConfigured()) {
    return NextResponse.json({ error: "Composio not configured - add COMPOSIO_API_KEY to env" }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  let entity = String(body.entity || "");
  let app = String(body.app || "");

  if (!entity) {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    entity = session.id;
    app = app || String(body.appId || "");
    const known = COMPOSIO_APPS.find((a) => a.id === app);
    if (known) app = known.appName;
  }
  if (!app) {
    return NextResponse.json({ error: "app (or appId) required" }, { status: 400 });
  }

  try {
    const link = await createConnectLinkV3(entity, app);
    if (!link) {
      return NextResponse.json({ success: true, setupFallback: true });
    }
    return NextResponse.json({ success: true, redirectUrl: link.redirectUrl, expiresAt: link.expiresAt });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "connect failed" },
      { status: 500 }
    );
  }
}

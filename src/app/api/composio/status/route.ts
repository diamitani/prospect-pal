/**
 * GET /api/composio/status
 * Two modes:
 *  - ?entity=<id>&apps=a,b  (signed-out wizard): per-app status for that entity.
 *  - signed-in session: status for all COMPOSIO_APPS (SettingsView shape).
 * Uses the Composio v3 REST API.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-supabase";
import { COMPOSIO_APPS, isComposioConfigured } from "@/lib/composio";
import { getConnectionStatusV3 } from "@/lib/composio-v3";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const entity = req.nextUrl.searchParams.get("entity") || "";
  const apps = (req.nextUrl.searchParams.get("apps") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!isComposioConfigured()) {
    if (entity) return NextResponse.json({ success: false, error: "Composio not configured" }, { status: 503 });
    return NextResponse.json({
      configured: false,
      statuses: COMPOSIO_APPS.map((app) => ({ appId: app.id, connected: false, accountId: null })),
    });
  }

  try {
    if (entity) {
      if (apps.length === 0) {
        return NextResponse.json({ success: false, error: "apps is required with entity" }, { status: 400 });
      }
      const status = await getConnectionStatusV3(entity, apps);
      return NextResponse.json({ success: true, data: status });
    }

    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const slugs = COMPOSIO_APPS.map((a) => a.appName);
    const bySlug = await getConnectionStatusV3(session.id, slugs);
    const statuses = COMPOSIO_APPS.map((app) => ({
      appId: app.id,
      connected: bySlug[app.appName]?.connected ?? false,
      accountId: bySlug[app.appName]?.accountId ?? null,
    }));
    return NextResponse.json({ configured: true, statuses });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "status failed" },
      { status: 500 }
    );
  }
}

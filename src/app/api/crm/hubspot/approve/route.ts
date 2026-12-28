/**
 * HubSpot write APPROVE — only after explicit approval of a preview payload.
 *
 * Write paths, in order:
 * 1. Direct: the user's vault HubSpot private-app token.
 * 2. Composio v3 tool execution on the user's connected HubSpot
 *    (requires COMPOSIO_API_KEY; honest 503 needs_credentials otherwise).
 *
 * Before writing, existing contacts are re-searched (dedupe read) and
 * duplicates are skipped + reported. Never auto-writes.
 */
import { NextRequest, NextResponse } from "next/server";
import { TABLES } from "@/lib/db/tables";
import { isUuid, ownsRow, requireUser } from "@/lib/harness/auth";
import { getDb } from "@/lib/harness/db";
import {
  executeComposioAction,
  isComposioConfigured,
} from "@/lib/composio";
import { getConnectionSecret } from "@/lib/connections/vault";
import {
  createHubSpotContactDirect,
  searchHubSpotDuplicates,
} from "@/lib/crm/hubspot";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const session = auth.session;
  try {
    const body = await req.json().catch(() => ({}));
    const previewId = body.preview_id || body.previewId;
    const approved = body.approved === true;
    if (!previewId || !isUuid(previewId)) {
      return NextResponse.json({ error: "preview_id required" }, { status: 400 });
    }
    if (!approved) {
      return NextResponse.json(
        { error: "Set approved:true to confirm the exact preview payload" },
        { status: 400 }
      );
    }

    const supabase = await getDb();
    if (!supabase) {
      return NextResponse.json({ error: "supabase_unavailable" }, { status: 503 });
    }

    const { data: preview, error } = await supabase
      .from(TABLES.crmWritePreviews)
      .select("*")
      .eq("id", previewId)
      .single();

    if (error || !preview || !ownsRow(auth.owner, preview)) {
      return NextResponse.json({ error: "preview_not_found" }, { status: 404 });
    }
    if (preview.status !== "pending") {
      return NextResponse.json(
        { error: `preview_status_${preview.status}` },
        { status: 409 }
      );
    }

    const vaultHubSpot = await getConnectionSecret(auth.owner.userId, "hubspot").catch(
      () => null
    );
    const vaultToken = vaultHubSpot?.secret ?? null;

    if (!vaultToken && !isComposioConfigured()) {
      await supabase
        .from(TABLES.crmWritePreviews)
        .update({
          status: "approved",
          decided_at: new Date().toISOString(),
          result: {
            applied: false,
            reason: "needs_credentials",
            detail:
              "No vault HubSpot token and COMPOSIO_API_KEY not set; HubSpot write not executed",
            actor: session.email || null,
          },
        })
        .eq("id", previewId);

      return NextResponse.json(
        {
          applied: false,
          status: "needs_credentials",
          message:
            "Preview approved and recorded, but the HubSpot write needs a connected HubSpot (Settings → Connections) or Composio (COMPOSIO_API_KEY + connected HubSpot). Nothing was written.",
          payload: preview.payload,
        },
        { status: 503 }
      );
    }

    const contacts =
      (preview.payload as { contacts?: Array<{ email?: string; properties?: Record<string, unknown> }> })
        ?.contacts || [];

    // Dedupe read immediately before writing; skip + report duplicates.
    const dedupe = await searchHubSpotDuplicates({
      emails: contacts.map((c) => c.email || "").filter(Boolean),
      userId: auth.owner.userId,
      vaultToken,
    });
    const duplicateSet = new Set(dedupe.duplicateEmails);
    const skippedDuplicates: string[] = [];
    const results: Array<Record<string, unknown>> = [];

    for (const c of contacts) {
      if (!c.email) continue;
      if (duplicateSet.has(c.email.toLowerCase())) {
        skippedDuplicates.push(c.email);
        results.push({ email: c.email, ok: false, skipped: "duplicate_in_hubspot" });
        continue;
      }
      const properties =
        (c.properties as Record<string, unknown>) || { email: c.email };
      if (vaultToken) {
        const r = await createHubSpotContactDirect(properties, vaultToken);
        if (r.ok) {
          results.push({ email: c.email, ok: true, via: "direct_token", result: r.data });
        } else if (r.duplicate) {
          skippedDuplicates.push(c.email);
          results.push({ email: c.email, ok: false, skipped: "duplicate_in_hubspot" });
        } else {
          results.push({ email: c.email, ok: false, via: "direct_token", error: r.error });
        }
      } else {
        // Composio entity = the approving user (their own connected HubSpot).
        const r = await executeComposioAction(
          "HUBSPOT_CREATE_CONTACT",
          properties,
          session.id
        );
        if ("error" in r) {
          results.push({
            email: c.email,
            ok: false,
            via: "composio",
            error: r.error,
            ...(r.code ? { code: r.code } : {}),
          });
        } else {
          results.push({ email: c.email, ok: true, via: "composio", result: r.data });
        }
      }
    }

    const applied = results.some((r) => r.ok);
    const applyResult = {
      applied,
      results,
      dedupe: {
        checked: dedupe.checked,
        method: dedupe.method,
        duplicate_emails: dedupe.duplicateEmails,
        skipped_duplicates: skippedDuplicates,
        ...(dedupe.error ? { error: dedupe.error } : {}),
      },
      actor: session.email || null,
    };

    await supabase
      .from(TABLES.crmWritePreviews)
      .update({
        status: applied || skippedDuplicates.length ? "applied" : "failed",
        decided_at: new Date().toISOString(),
        result: applyResult,
      })
      .eq("id", previewId);

    return NextResponse.json({
      ...applyResult,
      preview_id: previewId,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

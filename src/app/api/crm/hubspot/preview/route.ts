/**
 * HubSpot write PREVIEW — never writes. Returns exact payload for human
 * approval, after a dedupe READ against HubSpot (vault token or Composio)
 * so existing contacts are reported as duplicates, not re-created.
 */
import { NextRequest, NextResponse } from "next/server";
import { TABLES } from "@/lib/db/tables";
import { ownerOrFilter, requireUser } from "@/lib/harness/auth";
import { getDb } from "@/lib/harness/db";
import { getConnectionSecret } from "@/lib/connections/vault";
import { searchHubSpotDuplicates } from "@/lib/crm/hubspot";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    const leadIds: string[] = body.leadIds || body.lead_ids || [];
    if (!Array.isArray(leadIds) || leadIds.length === 0) {
      return NextResponse.json(
        { error: "leadIds required" },
        { status: 400 }
      );
    }

    const supabase = await getDb();
    if (!supabase) {
      return NextResponse.json({ error: "supabase_unavailable" }, { status: 503 });
    }

    const { data: leads, error } = await supabase
      .from(TABLES.leads)
      .select("*")
      .in("id", leadIds.slice(0, 200).map(String))
      .or(ownerOrFilter(auth.owner));

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const contacts = (leads || []).map((l) => ({
      email: l.email || null,
      properties: {
        email: l.email || null,
        firstname: (l.contact_name || l.name || "").split(" ")[0] || null,
        lastname:
          (l.contact_name || l.name || "").split(" ").slice(1).join(" ") || null,
        jobtitle: l.title || null,
        company: l.company || null,
        website: l.domain ? `https://${l.domain}` : null,
        hs_lead_status: "NEW",
        prospect_pal_tier: l.tier || null,
        prospect_pal_disposition: l.disposition || null,
        prospect_pal_score: l.icp_score || null,
      },
      blockers: l.blockers || [],
      skip_reason: !l.email
        ? "missing_email"
        : l.status === "suppressed"
          ? "suppressed"
          : l.status === "duplicate_prior_run"
            ? "duplicate_prior_run"
            : l.disposition === "excluded"
          ? "excluded"
          : l.verification_status === "accept_all"
            ? "accept_all_never_auto"
            : null,
    }));

    // Dedupe read: skip/report contacts already in HubSpot.
    const candidateEmails = contacts
      .filter((c) => !c.skip_reason && c.email)
      .map((c) => String(c.email));
    const vaultHubSpot = await getConnectionSecret(auth.owner.userId, "hubspot").catch(
      () => null
    );
    const dedupe = await searchHubSpotDuplicates({
      emails: candidateEmails,
      userId: auth.owner.userId,
      vaultToken: vaultHubSpot?.secret ?? null,
    });
    const duplicateSet = new Set(dedupe.duplicateEmails);
    for (const c of contacts) {
      if (!c.skip_reason && c.email && duplicateSet.has(String(c.email).toLowerCase())) {
        c.skip_reason = "duplicate_in_hubspot";
      }
    }

    const writable = contacts.filter((c) => !c.skip_reason && c.email);
    const skipped = contacts.filter((c) => c.skip_reason || !c.email);

    const payload = {
      provider: "hubspot",
      action: "contacts.upsert",
      mode: "preview_only",
      note: "No HubSpot write will occur until POST /api/crm/hubspot/approve with this preview id.",
      writable_count: writable.length,
      skipped_count: skipped.length,
      dedupe: {
        checked: dedupe.checked,
        method: dedupe.method,
        duplicate_emails: dedupe.duplicateEmails,
        ...(dedupe.error ? { error: dedupe.error } : {}),
      },
      contacts: writable,
      skipped,
    };

    const { data: preview, error: pErr } = await supabase
      .from(TABLES.crmWritePreviews)
      .insert({
        workspace_id: auth.owner.workspaceId,
        created_by: auth.owner.userId,
        provider: "hubspot",
        lead_ids: (leads || []).map((l) => l.id),
        payload,
        status: "pending",
      })
      .select("*")
      .single();

    if (pErr) {
      // Table may not exist yet — still return preview payload
      return NextResponse.json({
        preview_id: null,
        warning: pErr.message,
        payload,
      });
    }

    return NextResponse.json({ preview_id: preview.id, payload });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

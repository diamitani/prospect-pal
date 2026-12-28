/**
 * POST /api/crm/twenty/upsert — dedupe-aware upsert into the signed-in
 * user's own Twenty instance (instance URL + API key from the vault).
 *
 * Body: { leads: [{ email, firstName?, lastName?, jobTitle?, companyName?,
 * domain? }], approved: true }
 * Explicit approval is required, same as HubSpot approve. Existing people
 * (matched by email) and companies (matched by domain) are updated and
 * reported as duplicates instead of being re-created.
 * 503 needs_credentials when no Twenty connection is saved.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/harness/auth";
import { getConnectionSecret } from "@/lib/connections/vault";
import { createTwentyClient, TwentyApiError } from "@/lib/crm/twenty";

export const runtime = "nodejs";
export const maxDuration = 60;

interface LeadInput {
  email?: string;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  companyName?: string;
  domain?: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json().catch(() => ({}));
    if (body.approved !== true) {
      return NextResponse.json(
        { error: "Set approved:true to confirm the Twenty upsert" },
        { status: 400 }
      );
    }
    const leads: LeadInput[] = Array.isArray(body.leads)
      ? body.leads.slice(0, 100)
      : body.lead
        ? [body.lead]
        : [];
    const valid = leads.filter((l) => typeof l?.email === "string" && l.email.includes("@"));
    if (!valid.length) {
      return NextResponse.json({ error: "leads with email required" }, { status: 400 });
    }

    const saved = await getConnectionSecret(auth.owner.userId, "twenty").catch(() => null);
    if (!saved?.secret || !saved.instanceUrl) {
      return NextResponse.json(
        {
          applied: false,
          status: "needs_credentials",
          message:
            "No Twenty connection saved. Connect your Twenty instance (URL + API key) in Settings → Connections first. Nothing was written.",
        },
        { status: 503 }
      );
    }

    let client;
    try {
      client = createTwentyClient({ instanceUrl: saved.instanceUrl, apiKey: saved.secret });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid Twenty instance URL" },
        { status: 400 }
      );
    }

    const results: Array<Record<string, unknown>> = [];
    for (const lead of valid) {
      try {
        const r = await client.upsertLead({
          email: lead.email as string,
          firstName: lead.firstName ?? null,
          lastName: lead.lastName ?? null,
          jobTitle: lead.jobTitle ?? null,
          companyName: lead.companyName ?? null,
          domain: lead.domain ?? null,
        });
        results.push({
          email: lead.email,
          ok: true,
          duplicate: r.duplicate,
          person_id: r.person.record.id,
          company_id: r.company?.record.id ?? null,
          company_existed: r.company?.existed ?? null,
        });
      } catch (err) {
        results.push({
          email: lead.email,
          ok: false,
          error: err instanceof Error ? err.message : "Twenty upsert failed",
          ...(err instanceof TwentyApiError ? { status: err.status } : {}),
        });
      }
    }

    return NextResponse.json({
      applied: results.some((r) => r.ok),
      provider: "twenty",
      instance: client.baseUrl,
      results,
      duplicate_emails: results.filter((r) => r.duplicate).map((r) => r.email),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

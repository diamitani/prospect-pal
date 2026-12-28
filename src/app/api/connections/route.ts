/**
 * /api/connections — connect-your-instance credential vault.
 *
 * GET    list connection metadata for the signed-in user (never secrets)
 * POST   save/upsert a connection { provider, instanceUrl?, secret? }
 *        (secret omitted = keep the stored secret, instance-URL-only update)
 * DELETE remove a connection { provider } (or ?provider=)
 *
 * Auth required. When CONNECTIONS_ENCRYPTION_KEY or SUPABASE_SERVICE_ROLE_KEY
 * is absent, every method returns 503 with the exact setup message.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  INSTANCE_URL_PROVIDERS,
  assertSafeInstanceUrl,
  isConnectionProvider,
  type ConnectionProvider,
} from "@/lib/connections/vault";
import {
  deleteConnection,
  listConnections,
  upsertConnection,
} from "@/lib/connections/store";
import {
  connectionErrorResponse,
  readJsonBody,
  requireSessionUserId,
  unauthorized,
  vaultSetupResponse,
} from "@/lib/connections/route-helpers";

export const runtime = "nodejs";

export async function GET() {
  const setup = vaultSetupResponse();
  if (setup) return setup;
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();
  try {
    const connections = await listConnections(userId);
    return NextResponse.json({ configured: true, connections });
  } catch (err) {
    return connectionErrorResponse(err);
  }
}

interface SaveBody {
  provider?: string;
  instanceUrl?: string | null;
  secret?: string | null;
}

export async function POST(req: NextRequest) {
  const setup = vaultSetupResponse();
  if (setup) return setup;
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();

  const body = await readJsonBody<SaveBody>(req);
  if (!body || !isConnectionProvider(body.provider)) {
    return NextResponse.json(
      { error: "provider is required and must be a supported connection provider." },
      { status: 400 }
    );
  }
  const provider: ConnectionProvider = body.provider;
  const rawInstanceUrl = body.instanceUrl?.trim() || null;

  try {
    let instanceUrl: string | null = null;
    if ((INSTANCE_URL_PROVIDERS as readonly string[]).includes(provider)) {
      if (!rawInstanceUrl && provider !== "twenty") {
        return NextResponse.json(
          { error: `An instance URL is required to connect ${provider} (e.g. https://your-instance.example.com).` },
          { status: 400 }
        );
      }
      if (rawInstanceUrl) {
        // SSRF guard; store the normalized base (no query/fragment/credentials).
        const parsed = assertSafeInstanceUrl(rawInstanceUrl);
        instanceUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
      }
    } else if (rawInstanceUrl) {
      return NextResponse.json(
        { error: `${provider} uses a fixed API endpoint; do not send an instanceUrl.` },
        { status: 400 }
      );
    }

    const connection = await upsertConnection({
      userId,
      provider,
      instanceUrl,
      secret: body.secret ?? null,
    });
    return NextResponse.json({ configured: true, connection });
  } catch (err) {
    return connectionErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  const setup = vaultSetupResponse();
  if (setup) return setup;
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();

  const body = await readJsonBody<{ provider?: string }>(req).catch(() => null);
  const provider = body?.provider ?? req.nextUrl.searchParams.get("provider") ?? undefined;
  if (!isConnectionProvider(provider)) {
    return NextResponse.json(
      { error: "provider is required and must be a supported connection provider." },
      { status: 400 }
    );
  }
  try {
    const deleted = await deleteConnection(userId, provider);
    return NextResponse.json({ configured: true, provider, deleted });
  } catch (err) {
    return connectionErrorResponse(err);
  }
}

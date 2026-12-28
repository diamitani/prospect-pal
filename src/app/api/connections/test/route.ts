/**
 * POST /api/connections/test — test a provider connection.
 *
 * Body: { provider, instanceUrl?, secret? }
 * - With `secret`: tests those (unsaved) credentials; nothing is stored.
 * - Without `secret`: tests the signed-in user's saved connection and
 *   records status/last_tested_at on the row (except for providers with
 *   no implemented ping, which stay untested and return implemented:false).
 *
 * Auth required; 503 with setup message when the vault env is absent.
 * The secret is only ever sent in the POST body, never a query string.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  getConnectionSecret,
  isConnectionProvider,
} from "@/lib/connections/vault";
import { testProviderConnection } from "@/lib/connections/ping";
import { recordConnectionTest } from "@/lib/connections/store";
import {
  connectionErrorResponse,
  readJsonBody,
  requireSessionUserId,
  unauthorized,
  vaultSetupResponse,
} from "@/lib/connections/route-helpers";

export const runtime = "nodejs";
export const maxDuration = 30;

interface TestBody {
  provider?: string;
  instanceUrl?: string | null;
  secret?: string | null;
}

export async function POST(req: NextRequest) {
  const setup = vaultSetupResponse();
  if (setup) return setup;
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();

  const body = await readJsonBody<TestBody>(req);
  if (!body || !isConnectionProvider(body.provider)) {
    return NextResponse.json(
      { error: "provider is required and must be a supported connection provider." },
      { status: 400 }
    );
  }
  const provider = body.provider;

  try {
    let instanceUrl = body.instanceUrl?.trim() || null;
    let secret = body.secret?.trim() || null;
    const testingSaved = !secret;

    if (testingSaved) {
      const saved = await getConnectionSecret(userId, provider);
      if (!saved) {
        return NextResponse.json(
          { error: `No saved ${provider} connection to test. Save one first, or send credentials to test.` },
          { status: 404 }
        );
      }
      secret = saved.secret;
      instanceUrl = instanceUrl ?? saved.instanceUrl;
    }

    if (!secret) {
      return NextResponse.json(
        { error: `No saved ${provider} connection to test. Save one first, or send credentials to test.` },
        { status: 404 }
      );
    }
    const result = await testProviderConnection({ provider, instanceUrl, secret });

    if (testingSaved && result.implemented) {
      await recordConnectionTest(userId, provider, result.ok).catch(() => {
        // Status bookkeeping must not mask the actual test result.
      });
    }

    return NextResponse.json({
      configured: true,
      provider,
      ok: result.ok,
      implemented: result.implemented,
      message: result.message,
      ...(result.httpStatus ? { httpStatus: result.httpStatus } : {}),
    });
  } catch (err) {
    return connectionErrorResponse(err);
  }
}

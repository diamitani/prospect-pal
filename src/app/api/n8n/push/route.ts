/**
 * POST /api/n8n/push — canonical n8n deploy route.
 *
 * Pushes a generated workflow JSON into the signed-in user's n8n instance
 * and verifies it by fetching the created workflow back.
 *
 * Body: { workflowJson: string | object, workflowName?, n8nUrl?, n8nApiKey? }
 * When n8nUrl/n8nApiKey are omitted, the user's saved n8n connection from
 * the vault (/api/connections) is used. Credentials are accepted only in
 * the POST body — never in a query string (the old GET ?url=&key= test
 * endpoint is gone; use POST /api/connections/test).
 */
import { NextRequest, NextResponse } from "next/server";
import { getConnectionSecret } from "@/lib/connections/vault";
import { deployWorkflowToN8n } from "@/lib/connections/n8n-deploy";
import {
  connectionErrorResponse,
  readJsonBody,
  requireSessionUserId,
  unauthorized,
} from "@/lib/connections/route-helpers";

export const runtime = "nodejs";
export const maxDuration = 30;

interface PushBody {
  n8nUrl?: string;
  n8nApiKey?: string;
  workflowJson?: string | Record<string, unknown>;
  workflowName?: string;
}

export async function POST(req: NextRequest) {
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();

  const body = await readJsonBody<PushBody>(req);
  if (!body || body.workflowJson == null) {
    return NextResponse.json(
      { error: "workflowJson is required" },
      { status: 400 }
    );
  }

  let workflow: unknown;
  if (typeof body.workflowJson === "string") {
    try {
      workflow = JSON.parse(body.workflowJson);
    } catch {
      return NextResponse.json(
        { error: "Invalid workflow JSON — could not parse" },
        { status: 400 }
      );
    }
  } else {
    workflow = body.workflowJson;
  }

  try {
    let instanceUrl = body.n8nUrl?.trim() || null;
    let apiKey = body.n8nApiKey?.trim() || null;

    if (!instanceUrl || !apiKey) {
      const saved = await getConnectionSecret(userId, "n8n");
      if (saved) {
        instanceUrl = instanceUrl ?? saved.instanceUrl;
        apiKey = apiKey ?? saved.secret;
      }
    }

    if (!instanceUrl || !apiKey) {
      return NextResponse.json(
        {
          error:
            "No n8n connection available. Connect your n8n instance in Settings → Connections, " +
            "or send n8nUrl and n8nApiKey in the request body.",
        },
        { status: 400 }
      );
    }

    const result = await deployWorkflowToN8n({
      instanceUrl,
      apiKey,
      workflow,
      workflowName: body.workflowName,
    });

    return NextResponse.json(
      {
        success: result.ok,
        verified: result.verified ?? false,
        workflowId: result.workflowId,
        workflowUrl: result.workflowUrl,
        nodeCount: result.nodeCount,
        name: result.name,
        message: result.message,
        ...(result.ok ? {} : { error: result.message }),
      },
      { status: result.httpStatus }
    );
  } catch (err) {
    // assertSafeInstanceUrl validation errors land here.
    return connectionErrorResponse(err);
  }
}

/**
 * The old GET connectivity test took the API key in the query string
 * (?url=&key=), which leaks into logs/history. Removed: use
 * POST /api/connections/test with credentials in the body.
 */
export async function GET() {
  const userId = await requireSessionUserId();
  if (!userId) return unauthorized();
  return NextResponse.json(
    {
      error:
        "GET /api/n8n/push is removed — API keys must never travel in a query string. " +
        "Use POST /api/connections/test to test an n8n connection, or POST /api/n8n/push to deploy.",
    },
    { status: 410 }
  );
}

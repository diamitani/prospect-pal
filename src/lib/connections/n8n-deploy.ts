/**
 * Deploy a workflow JSON into a user's n8n instance and verify it landed.
 * Server-only. Used by the canonical POST /api/n8n/push route.
 * The API key travels only in the X-N8N-API-KEY header, never in a URL,
 * and is never included in returned messages.
 */
import { instanceBaseUrl } from "./vault";

export interface N8nDeployResult {
  ok: boolean;
  /** HTTP status to return to our caller. */
  httpStatus: number;
  workflowId?: string;
  workflowUrl?: string;
  nodeCount?: number;
  name?: string;
  verified?: boolean;
  message: string;
}

const TIMEOUT_MS = 15_000;

interface N8nWorkflowShape {
  id?: string;
  name?: string;
  nodes?: unknown[];
  connections?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  data?: { id?: string; name?: string };
}

async function n8nFetch(
  url: string,
  apiKey: string,
  init: { method?: string; body?: string } = {}
): Promise<Response> {
  return fetch(url, {
    method: init.method ?? "GET",
    headers: {
      "X-N8N-API-KEY": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: init.body,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function upstreamError(action: string, status: number, bodyText: string): string {
  if (status >= 300 && status < 400) {
    return `n8n redirected the ${action} request (HTTP ${status}). Use the instance's final https URL directly.`;
  }
  if (status === 401 || status === 403) {
    return "Invalid n8n API key — check Settings → API in your n8n instance.";
  }
  const detail = bodyText.trim().slice(0, 300);
  return `n8n ${action} failed (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

/**
 * Validate credentials, create the workflow (inactive), then verify by
 * fetching the created workflow back. Throws only for unsafe instance URLs
 * (assertSafeInstanceUrl via instanceBaseUrl); all provider/network
 * failures return ok:false with an honest message.
 */
export async function deployWorkflowToN8n(input: {
  instanceUrl: string;
  apiKey: string;
  workflow: unknown;
  workflowName?: string;
}): Promise<N8nDeployResult> {
  const base = instanceBaseUrl(input.instanceUrl); // SSRF guard

  const workflow = (input.workflow ?? {}) as N8nWorkflowShape;
  if (!Array.isArray(workflow.nodes)) {
    return {
      ok: false,
      httpStatus: 400,
      message: "Workflow JSON must contain a nodes array.",
    };
  }

  // Step 1: validate credentials by listing workflows.
  let testRes: Response;
  try {
    testRes = await n8nFetch(`${base}/api/v1/workflows?limit=1`, input.apiKey);
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      message: `Cannot reach n8n instance at ${base}. Check the URL and make sure it is publicly accessible.`,
    };
  }
  if (!testRes.ok) {
    return {
      ok: false,
      httpStatus: 400,
      message: upstreamError("credential check", testRes.status, await testRes.text().catch(() => "")),
    };
  }

  // Step 2: create the workflow. New workflows start inactive in n8n;
  // the user reviews and activates manually.
  const name =
    input.workflowName?.trim() ||
    workflow.name ||
    `Prospect PAL — ${new Date().toLocaleDateString()}`;
  const createPayload = {
    name,
    nodes: workflow.nodes,
    connections: workflow.connections ?? {},
    settings:
      workflow.settings && typeof workflow.settings === "object"
        ? workflow.settings
        : { executionOrder: "v1" },
  };

  let createRes: Response;
  try {
    createRes = await n8nFetch(`${base}/api/v1/workflows`, input.apiKey, {
      method: "POST",
      body: JSON.stringify(createPayload),
    });
  } catch {
    return {
      ok: false,
      httpStatus: 502,
      message: `Failed to create workflow in n8n at ${base} (network error or timeout).`,
    };
  }
  if (!createRes.ok) {
    return {
      ok: false,
      httpStatus: 400,
      message: upstreamError("workflow create", createRes.status, await createRes.text().catch(() => "")),
    };
  }

  const created = (await createRes.json().catch(() => ({}))) as N8nWorkflowShape;
  const workflowId = created.id ?? created.data?.id;
  if (!workflowId) {
    return {
      ok: false,
      httpStatus: 502,
      verified: false,
      name,
      nodeCount: createPayload.nodes.length,
      message: "n8n accepted the workflow but returned no workflow id, so the deploy could not be verified. Check your n8n instance.",
    };
  }

  // Step 3: verify by fetching the created workflow back.
  let verified = false;
  try {
    const verifyRes = await n8nFetch(
      `${base}/api/v1/workflows/${encodeURIComponent(workflowId)}`,
      input.apiKey
    );
    verified = verifyRes.ok;
  } catch {
    verified = false;
  }

  const workflowUrl = `${base}/workflow/${workflowId}`;
  if (!verified) {
    return {
      ok: false,
      httpStatus: 502,
      workflowId,
      workflowUrl,
      name,
      nodeCount: createPayload.nodes.length,
      verified: false,
      message: `Workflow "${name}" was created in n8n (id ${workflowId}) but could not be verified by fetching it back. Open it in n8n to confirm.`,
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    workflowId,
    workflowUrl,
    name,
    nodeCount: createPayload.nodes.length,
    verified: true,
    message: `Workflow "${name}" created and verified in your n8n instance. Click "Open in n8n" to view the canvas.`,
  };
}

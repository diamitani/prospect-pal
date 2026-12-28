/**
 * Composio Integration Library — v3 REST only.
 *
 * The composio-core SDK targeted the retired v1 API and has been removed;
 * connection status, connect links and tool execution all go through
 * src/lib/composio-v3.ts (backend.composio.dev/api/v3). Entity/user id
 * binding: the userId passed here is the Composio user_id whose connected
 * accounts execute the tool.
 *
 * Used by: /api/composio/* routes, HubSpot approve, prospecting enrichment,
 * MCP steps. NOTE for coordinator: composio-core can now be dropped from
 * package.json dependencies.
 */

import {
  ComposioNotConfiguredError,
  createConnectLinkV3,
  executeToolV3,
  getConnectionStatusV3,
  isComposioV3Configured,
  listToolsV3,
} from "./composio-v3";

export const runtime = "nodejs";

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------

// Apps we support + their metadata
export const COMPOSIO_APPS = [
  {
    id:       "apollo",
    appName:  "apollo",
    name:     "Apollo",
    emoji:    "🏺",
    desc:     "250M+ contact database for lead search",
    category: "lead-source",
    color:    "#3B82F6",
  },
  {
    id:       "hunter",
    appName:  "hunter",
    name:     "Hunter",
    emoji:    "🎯",
    desc:     "Domain email search + verification (BYOK enrichment)",
    category: "lead-source",
    color:    "#FF5722",
  },
  {
    id:       "twenty",
    appName:  "twenty",
    name:     "Twenty CRM",
    emoji:    "🎯",
    desc:     "Open-source CRM sync & lead deduplication",
    category: "crm",
    color:    "#111827",
  },
  {
    id:       "hubspot",
    appName:  "hubspot",
    name:     "HubSpot",
    emoji:    "🔶",
    desc:     "CRM sync, contact deduplication",
    category: "crm",
    color:    "#FF7A59",
  },
  {
    id:       "salesforce",
    appName:  "salesforce",
    name:     "Salesforce",
    emoji:    "☁️",
    desc:     "Enterprise CRM integration",
    category: "crm",
    color:    "#00A1E0",
  },
  {
    id:       "slack",
    appName:  "slack",
    name:     "Slack",
    emoji:    "💬",
    desc:     "Approval gate & daily summaries",
    category: "notifications",
    color:    "#4ADE80",
  },
  {
    id:       "gmail",
    appName:  "gmail",
    name:     "Gmail",
    emoji:    "📧",
    desc:     "Email sending fallback",
    category: "sequencer",
    color:    "#EA4335",
  },
  {
    id:       "linkedin",
    appName:  "linkedin",
    name:     "LinkedIn",
    emoji:    "💼",
    desc:     "Professional network prospecting",
    category: "lead-source",
    color:    "#0077B5",
  },
] as const;

export type ComposioAppId = typeof COMPOSIO_APPS[number]["id"];

// ---------------------------------------------------------------------------
// CONNECTION MANAGEMENT
// ---------------------------------------------------------------------------

export interface ConnectionStatus {
  appId:     string;
  connected: boolean;
  accountId: string | null;
}

/** Return connection status for all supported apps for a given user */
export async function getConnectionStatuses(userId: string): Promise<ConnectionStatus[]> {
  if (!isComposioV3Configured()) {
    return COMPOSIO_APPS.map((app) => ({ appId: app.id, connected: false, accountId: null }));
  }
  try {
    const bySlug = await getConnectionStatusV3(
      userId,
      COMPOSIO_APPS.map((app) => app.appName)
    );
    return COMPOSIO_APPS.map((app) => ({
      appId: app.id,
      connected: !!bySlug[app.appName]?.connected,
      accountId: bySlug[app.appName]?.accountId ?? null,
    }));
  } catch (err) {
    console.error("[composio] getConnectionStatuses failed:", err);
    return COMPOSIO_APPS.map((app) => ({ appId: app.id, connected: false, accountId: null }));
  }
}

/**
 * Initiate OAuth connection flow — returns the hosted connect URL.
 * v3 connect links are created against the app's auth config; the legacy
 * redirectUrl argument is accepted for caller compatibility but the v3
 * hosted flow controls its own callback.
 */
export async function initiateConnection(
  appId: string,
  userId: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  redirectUrl: string
): Promise<{ redirectUrl: string } | { error: string }> {
  try {
    const app = COMPOSIO_APPS.find((a) => a.id === appId);
    if (!app) return { error: `Unknown app: ${appId}` };
    if (!isComposioV3Configured()) {
      return { error: "composio_not_configured: COMPOSIO_API_KEY is not set" };
    }
    const link = await createConnectLinkV3(userId, app.appName);
    if (!link?.redirectUrl) return { error: "No redirect URL returned from Composio" };
    return { redirectUrl: link.redirectUrl };
  } catch (err) {
    console.error("[composio] initiateConnection failed:", err);
    return { error: err instanceof Error ? err.message : "Connection initiation failed" };
  }
}

// ---------------------------------------------------------------------------
// ACTION EXECUTION (for agent tool calling)
// ---------------------------------------------------------------------------

export type ExecuteComposioResult =
  | { data: unknown }
  | { error: string; code?: string; status?: number };

/**
 * Execute a Composio tool on behalf of a user via v3 REST
 * (POST /api/v3/tools/execute/{tool_slug}, user_id = entity binding).
 * When COMPOSIO_API_KEY is absent this returns an honest
 * { error, code: "composio_not_configured", status: 503 } — never a fake
 * success. Tool-level failures also return { error }.
 */
export async function executeComposioAction(
  action: string,
  params: Record<string, unknown>,
  userId: string
): Promise<ExecuteComposioResult> {
  try {
    const result = await executeToolV3(action, params, userId);
    if (!result.successful) {
      return { error: result.error || "Action execution failed" };
    }
    return { data: result.data };
  } catch (err) {
    if (err instanceof ComposioNotConfiguredError) {
      return { error: err.message, code: err.code, status: 503 };
    }
    console.error(`[composio] executeToolV3(${action}) failed:`, err);
    return { error: err instanceof Error ? err.message : "Action execution failed" };
  }
}

/** Get tools schema for a set of apps (for agent tool definitions) */
export async function getAppTools(
  appIds: string[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  userId: string
): Promise<unknown[]> {
  try {
    const perApp = await Promise.all(appIds.map((appId) => listToolsV3(appId)));
    return perApp.flat();
  } catch (err) {
    console.error("[composio] getAppTools failed:", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

/** True if Composio API key is configured */
export const isComposioConfigured = (): boolean => isComposioV3Configured();

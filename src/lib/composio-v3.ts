/**
 * Composio v3 REST helpers. The composio-core SDK targeted the retired v1
 * API; everything (connect links, connection status, tool execution) now
 * goes through the v3 REST API at backend.composio.dev/api/v3.
 * Used by /api/composio/*, HubSpot approve, and prospecting enrichment.
 */

const BASE = "https://backend.composio.dev/api/v3";

function key(): string {
  const k = process.env.COMPOSIO_API_KEY;
  if (!k) throw new Error("COMPOSIO_API_KEY is not set");
  return k;
}

export interface V3ConnectionStatus {
  connected: boolean;
  accountId: string | null;
}

/** Per-app ACTIVE connection status for one Composio user_id (entity). */
export async function getConnectionStatusV3(
  entityId: string,
  appSlugs: string[]
): Promise<Record<string, V3ConnectionStatus>> {
  const res = await fetch(`${BASE}/connected_accounts?limit=200`, {
    headers: { "x-api-key": key() },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`composio status ${res.status}`);
  const data = await res.json();
  const items: Array<{ toolkit?: { slug?: string }; user_id?: string; id?: string; status?: string }> =
    data.items || [];
  const out: Record<string, V3ConnectionStatus> = {};
  for (const slug of appSlugs) {
    const match = items.find(
      (a) => a.toolkit?.slug === slug && a.user_id === entityId && a.status === "ACTIVE"
    );
    out[slug] = { connected: !!match, accountId: match?.id ?? null };
  }
  return out;
}

async function findAuthConfig(appSlug: string): Promise<string | null> {
  const res = await fetch(`${BASE}/auth_configs?limit=200`, {
    headers: { "x-api-key": key() },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = await res.json();
  const items: Array<{ id?: string; name?: string; is_disabled?: boolean }> = data.items || [];
  const match = items.find(
    (c) => c.id && !c.is_disabled && (c.name || "").toLowerCase().startsWith(appSlug)
  );
  return match?.id || null;
}

async function createManagedAuthConfig(appSlug: string): Promise<string | null> {
  const res = await fetch(`${BASE}/auth_configs`, {
    method: "POST",
    headers: { "x-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `${appSlug}-prospectpal`,
      toolkit: appSlug,
      type: "use_composio_managed_auth",
    }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  return data.id || data.auth_config?.id || null;
}

/** Create a ~10-minute hosted connect link for one app. Null when unavailable. */
export async function createConnectLinkV3(
  entityId: string,
  appSlug: string
): Promise<{ redirectUrl: string; expiresAt?: string } | null> {
  let authConfigId = await findAuthConfig(appSlug);
  if (!authConfigId) authConfigId = await createManagedAuthConfig(appSlug);
  if (!authConfigId) return null;
  const res = await fetch(`${BASE}/connected_accounts/link`, {
    method: "POST",
    headers: { "x-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({ auth_config_id: authConfigId, user_id: entityId }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  if (!data.redirect_url) return null;
  return { redirectUrl: data.redirect_url, expiresAt: data.expires_at };
}

// ---------------------------------------------------------------------------
// TOOL EXECUTION (v3)
// POST /api/v3/tools/execute/{tool_slug}
// Body: { user_id, arguments, connected_account_id? }
// The user_id binds execution to that entity's connected account for the
// tool's toolkit — the same entity id used when creating the connect link.
// ---------------------------------------------------------------------------

export const isComposioV3Configured = (): boolean => !!process.env.COMPOSIO_API_KEY;

export class ComposioNotConfiguredError extends Error {
  readonly code = "composio_not_configured";
  readonly status = 503;
  constructor() {
    super("COMPOSIO_API_KEY is not set; Composio tool execution is unavailable");
    this.name = "ComposioNotConfiguredError";
  }
}

export interface ExecuteToolV3Options {
  /** Pin execution to a specific connected account instead of user_id lookup. */
  connectedAccountId?: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
}

export interface ExecuteToolV3Result {
  /** Provider payload (v3 `data` field), unwrapped. */
  data: unknown;
  successful: boolean;
  error: string | null;
  logId: string | null;
}

/**
 * Execute one Composio tool (e.g. HUBSPOT_CREATE_CONTACT, APOLLO_PEOPLE_SEARCH)
 * for a user/entity via the v3 REST API.
 *
 * Throws ComposioNotConfiguredError (503) when COMPOSIO_API_KEY is absent —
 * callers must surface that honestly instead of pretending the tool ran.
 * Throws on transport/HTTP failure; a tool-level failure returns
 * { successful: false, error } so callers can report it per-record.
 */
export async function executeToolV3(
  toolSlug: string,
  args: Record<string, unknown>,
  userId: string,
  options: ExecuteToolV3Options = {}
): Promise<ExecuteToolV3Result> {
  if (!isComposioV3Configured()) throw new ComposioNotConfiguredError();
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(`${BASE}/tools/execute/${encodeURIComponent(toolSlug)}`, {
    method: "POST",
    headers: { "x-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({
      user_id: userId,
      arguments: args,
      ...(options.connectedAccountId
        ? { connected_account_id: options.connectedAccountId }
        : {}),
    }),
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const detail =
      (typeof payload.message === "string" && payload.message) ||
      (typeof payload.error === "string" && payload.error) ||
      `composio execute ${toolSlug} returned ${res.status}`;
    throw new Error(detail);
  }
  const successful = payload.successful !== false && payload.successfull !== false;
  return {
    data: payload.data ?? payload,
    successful,
    error: successful
      ? null
      : typeof payload.error === "string"
        ? payload.error
        : "tool_returned_unsuccessful",
    logId: typeof payload.log_id === "string" ? payload.log_id : null,
  };
}

/** List v3 tool schemas for one toolkit slug (agent tool definitions). */
export async function listToolsV3(
  toolkitSlug: string,
  fetchImpl: typeof fetch = fetch
): Promise<unknown[]> {
  if (!isComposioV3Configured()) return [];
  const res = await fetchImpl(
    `${BASE}/tools?toolkit_slug=${encodeURIComponent(toolkitSlug)}&limit=100`,
    { headers: { "x-api-key": key() }, cache: "no-store" }
  );
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { items?: unknown[] };
  return Array.isArray(data.items) ? data.items : [];
}

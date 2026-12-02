/**
 * Composio v3 REST helpers (the composio-core SDK in composio.ts targets the
 * retired v1 API). Used by /api/composio/status and /api/composio/connect.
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

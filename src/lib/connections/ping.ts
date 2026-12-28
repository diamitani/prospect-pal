/**
 * Per-provider connection test pings. Server-only.
 * Every fetch to a user-supplied URL goes through assertSafeInstanceUrl,
 * refuses redirects (a redirect could bounce to a private address), times
 * out, and never echoes the secret back in messages.
 */
import { instanceBaseUrl, type ConnectionProvider } from "./vault";

export interface ConnectionTestResult {
  ok: boolean;
  /** false when we have no ping implemented for this provider yet. */
  implemented: boolean;
  message: string;
  /** HTTP status from the provider, when we got one. */
  httpStatus?: number;
}

const TIMEOUT_MS = 10_000;

async function ping(
  url: string,
  headers: Record<string, string>
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json", ...headers },
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function describeFailure(providerLabel: string, status: number): string {
  if (status >= 300 && status < 400) {
    return `${providerLabel} redirected the request (HTTP ${status}). Check the instance URL — use the final https URL directly.`;
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} rejected the API key (HTTP ${status}). Check the key and its permissions.`;
  }
  if (status === 404) {
    return `${providerLabel} returned 404 — the instance URL may be wrong or the API is not enabled there.`;
  }
  return `${providerLabel} returned HTTP ${status}.`;
}

async function runPing(
  providerLabel: string,
  url: string,
  headers: Record<string, string>,
  successMessage: (body: unknown) => string
): Promise<ConnectionTestResult> {
  try {
    const { status, body } = await ping(url, headers);
    if (status >= 200 && status < 300) {
      return { ok: true, implemented: true, httpStatus: status, message: successMessage(body) };
    }
    return { ok: false, implemented: true, httpStatus: status, message: describeFailure(providerLabel, status) };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      implemented: true,
      message: timedOut
        ? `${providerLabel} did not respond within ${TIMEOUT_MS / 1000}s. Check the instance URL is publicly reachable.`
        : `Could not reach ${providerLabel}. Check the instance URL is correct and publicly reachable.`,
    };
  }
}

const NOT_IMPLEMENTED: Partial<Record<ConnectionProvider, string>> = {
  salesforce: "Salesforce",
  apollo: "Apollo",
  smartlead: "Smartlead",
  instantly: "Instantly",
};

/**
 * Test credentials for a provider. `instanceUrl` is required for n8n and
 * salesforce, optional for twenty (defaults to Twenty Cloud), and ignored
 * for fixed-API providers. Throws only for an unsafe/invalid instance URL
 * (caller maps that to 400); provider failures return ok:false.
 */
export async function testProviderConnection(input: {
  provider: ConnectionProvider;
  instanceUrl?: string | null;
  secret: string;
}): Promise<ConnectionTestResult> {
  const { provider, secret } = input;
  const instanceUrl = input.instanceUrl?.trim() || null;

  switch (provider) {
    case "n8n": {
      if (!instanceUrl) {
        return { ok: false, implemented: true, message: "An n8n instance URL is required (e.g. https://yourname.app.n8n.cloud)." };
      }
      const base = instanceBaseUrl(instanceUrl); // SSRF guard; throws on unsafe
      return runPing(
        "n8n",
        `${base}/api/v1/workflows?limit=1`,
        { "X-N8N-API-KEY": secret },
        (body) => {
          const count = (body as { count?: number } | null)?.count;
          return typeof count === "number"
            ? `Connected to n8n — ${count} workflow${count === 1 ? "" : "s"} in this instance.`
            : "Connected to n8n.";
        }
      );
    }
    case "twenty": {
      const base = instanceUrl ? instanceBaseUrl(instanceUrl) : "https://api.twenty.com";
      return runPing(
        "Twenty",
        `${base}/rest/companies?limit=1`,
        { Authorization: `Bearer ${secret}` },
        () => "Connected to Twenty CRM."
      );
    }
    case "anthropic":
      return runPing(
        "Anthropic",
        "https://api.anthropic.com/v1/models?limit=1",
        { "x-api-key": secret, "anthropic-version": "2023-06-01" },
        () => "Connected to Anthropic — API key is valid."
      );
    case "openai":
      return runPing(
        "OpenAI",
        "https://api.openai.com/v1/models",
        { Authorization: `Bearer ${secret}` },
        () => "Connected to OpenAI — API key is valid."
      );
    case "openrouter":
      return runPing(
        "OpenRouter",
        "https://openrouter.ai/api/v1/auth/key",
        { Authorization: `Bearer ${secret}` },
        () => "Connected to OpenRouter — API key is valid."
      );
    case "hubspot":
      return runPing(
        "HubSpot",
        "https://api.hubapi.com/crm/v3/objects/contacts?limit=1",
        { Authorization: `Bearer ${secret}` },
        () => "Connected to HubSpot."
      );
    case "composio":
      return runPing(
        "Composio",
        "https://backend.composio.dev/api/v3/connected_accounts?limit=1",
        { "x-api-key": secret },
        () => "Connected to Composio — API key is valid."
      );
    default: {
      const label = NOT_IMPLEMENTED[provider] ?? provider;
      return {
        ok: false,
        implemented: false,
        message: `Connection test is not implemented for ${label} yet — the key can be saved, but it is unverified.`,
      };
    }
  }
}

/**
 * HubSpot dedupe read + direct write (connect-your-instance).
 *
 * Before any HubSpot contact write, existing contacts are searched so
 * duplicates are skipped and reported instead of re-created:
 * - Direct: vault HubSpot private-app token ->
 *   POST https://api.hubapi.com/crm/v3/objects/contacts/batch/read
 *   (idProperty=email), and create via POST /crm/v3/objects/contacts.
 * - Composio: HUBSPOT search tool (slug overridable via
 *   COMPOSIO_HUBSPOT_SEARCH_ACTION) on the user's connected HubSpot.
 */
import { executeComposioAction, isComposioConfigured } from "@/lib/composio";

export interface HubSpotDedupeResult {
  /** false when no read path was available or the read failed. */
  checked: boolean;
  method: "direct_token" | "composio" | "none";
  /** Lowercased emails already present in HubSpot. */
  duplicateEmails: string[];
  error?: string;
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

/** Recursively collect email-shaped strings from a provider payload. */
export function collectEmails(payload: unknown, into = new Set<string>(), depth = 0): Set<string> {
  if (depth > 8 || payload == null) return into;
  if (typeof payload === "string") {
    for (const match of payload.match(EMAIL_RE) || []) into.add(match.toLowerCase());
    return into;
  }
  if (Array.isArray(payload)) {
    for (const item of payload) collectEmails(item, into, depth + 1);
    return into;
  }
  if (typeof payload === "object") {
    for (const value of Object.values(payload as Record<string, unknown>)) {
      collectEmails(value, into, depth + 1);
    }
  }
  return into;
}

export async function searchHubSpotDuplicatesDirect(
  emails: string[],
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<HubSpotDedupeResult> {
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return { checked: true, method: "direct_token", duplicateEmails: [] };
  try {
    const res = await fetchImpl(
      "https://api.hubapi.com/crm/v3/objects/contacts/batch/read",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          properties: ["email", "firstname", "lastname", "company"],
          idProperty: "email",
          inputs: wanted.map((email) => ({ id: email })),
        }),
      }
    );
    if (!res.ok) {
      return {
        checked: false,
        method: "direct_token",
        duplicateEmails: [],
        error: `HubSpot batch read returned ${res.status}`,
      };
    }
    const payload = (await res.json().catch(() => ({}))) as {
      results?: Array<{ properties?: { email?: string } }>;
    };
    const found = new Set(
      (payload.results || [])
        .map((r) => r.properties?.email?.trim().toLowerCase())
        .filter((e): e is string => !!e)
    );
    return {
      checked: true,
      method: "direct_token",
      duplicateEmails: wanted.filter((e) => found.has(e)),
    };
  } catch (err) {
    return {
      checked: false,
      method: "direct_token",
      duplicateEmails: [],
      error: err instanceof Error ? err.message : "HubSpot search failed",
    };
  }
}

export async function searchHubSpotDuplicatesComposio(
  emails: string[],
  userId: string
): Promise<HubSpotDedupeResult> {
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return { checked: true, method: "composio", duplicateEmails: [] };
  const action = process.env.COMPOSIO_HUBSPOT_SEARCH_ACTION || "HUBSPOT_SEARCH_CONTACTS";
  const duplicates: string[] = [];
  for (const email of wanted) {
    const result = await executeComposioAction(action, { query: email }, userId);
    if ("error" in result) {
      return {
        checked: false,
        method: "composio",
        duplicateEmails: duplicates,
        error: result.error,
      };
    }
    if (collectEmails(result.data).has(email)) duplicates.push(email);
  }
  return { checked: true, method: "composio", duplicateEmails: duplicates };
}

/**
 * Best available dedupe read: vault token first, then Composio, else an
 * honest unchecked result (callers report it; they never claim dedupe ran).
 */
export async function searchHubSpotDuplicates(input: {
  emails: string[];
  userId: string;
  vaultToken?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<HubSpotDedupeResult> {
  if (input.vaultToken) {
    return searchHubSpotDuplicatesDirect(input.emails, input.vaultToken, input.fetchImpl);
  }
  if (isComposioConfigured()) {
    return searchHubSpotDuplicatesComposio(input.emails, input.userId);
  }
  return {
    checked: false,
    method: "none",
    duplicateEmails: [],
    error: "No HubSpot read path: connect HubSpot in Settings → Connections or configure Composio.",
  };
}

/** Direct contact create with a vault private-app token. 409 = duplicate. */
export async function createHubSpotContactDirect(
  properties: Record<string, unknown>,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; data: unknown } | { ok: false; error: string; duplicate?: boolean }> {
  try {
    const res = await fetchImpl("https://api.hubapi.com/crm/v3/objects/contacts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ properties }),
    });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 409) {
      return { ok: false, error: "Contact already exists in HubSpot", duplicate: true };
    }
    if (!res.ok) {
      const message =
        (payload as { message?: string })?.message || `HubSpot create returned ${res.status}`;
      return { ok: false, error: message };
    }
    return { ok: true, data: payload };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "HubSpot create failed" };
  }
}

/**
 * Connections vault — server-only storage for user-supplied instance
 * credentials ("connect your instance": n8n, LLM providers, CRMs, ...).
 *
 * Secrets are encrypted at rest with AES-256-GCM using
 * CONNECTIONS_ENCRYPTION_KEY (base64 or hex encoded 32-byte key) and stored
 * in public.ppal_connections (see supabase/migrations/*_ppal_connections.sql).
 * Plaintext secrets must never be logged, returned from an API route, or
 * sent to the browser. The only way out is getConnectionSecret(), for
 * server-side calls to the provider the user connected.
 *
 * NEVER import this module from client components.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase-admin";

export type ConnectionProvider =
  | "n8n"
  | "anthropic"
  | "openai"
  | "openrouter"
  | "hubspot"
  | "twenty"
  | "salesforce"
  | "composio"
  | "apollo"
  | "smartlead"
  | "instantly";

export const CONNECTION_PROVIDERS: readonly ConnectionProvider[] = [
  "n8n",
  "anthropic",
  "openai",
  "openrouter",
  "hubspot",
  "twenty",
  "salesforce",
  "composio",
  "apollo",
  "smartlead",
  "instantly",
] as const;

export function isConnectionProvider(value: unknown): value is ConnectionProvider {
  return (
    typeof value === "string" &&
    (CONNECTION_PROVIDERS as readonly string[]).includes(value)
  );
}

/** Providers where the user points us at their own instance URL. */
export const INSTANCE_URL_PROVIDERS: readonly ConnectionProvider[] = [
  "n8n",
  "twenty",
  "salesforce",
] as const;

export class ConnectionsSetupError extends Error {
  readonly code = "connections_not_configured";
  constructor(message: string) {
    super(message);
    this.name = "ConnectionsSetupError";
  }
}

export const ENCRYPTION_KEY_SETUP_MESSAGE =
  "Connections vault is not configured: set CONNECTIONS_ENCRYPTION_KEY to a base64-encoded 32-byte key " +
  "(generate one with `openssl rand -base64 32`) in the server environment, then redeploy. " +
  "Without it, user connection secrets cannot be encrypted or stored.";

export const SERVICE_ROLE_SETUP_MESSAGE =
  "Connections vault is not configured: set SUPABASE_SERVICE_ROLE_KEY (and NEXT_PUBLIC_SUPABASE_URL) " +
  "in the server environment, then redeploy. Without it, user connections cannot be read or stored server-side.";

/**
 * Returns a setup error message when the vault cannot operate, or null when
 * both the encryption key and the Supabase service-role client are present.
 * Safe to surface to signed-in users (names env vars, never values).
 */
export function connectionsSetupError(): string | null {
  try {
    getEncryptionKey();
  } catch (err) {
    return err instanceof Error ? err.message : ENCRYPTION_KEY_SETUP_MESSAGE;
  }
  if (!createAdminClient()) return SERVICE_ROLE_SETUP_MESSAGE;
  return null;
}

function getEncryptionKey(): Buffer {
  const raw = process.env.CONNECTIONS_ENCRYPTION_KEY?.trim();
  if (!raw) throw new ConnectionsSetupError(ENCRYPTION_KEY_SETUP_MESSAGE);

  let key: Buffer | null = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, "hex");
  } else {
    // Accept standard base64 and base64url.
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    try {
      const decoded = Buffer.from(normalized, "base64");
      // Buffer.from is lenient about invalid chars; require a clean roundtrip
      // (modulo padding) so a mistyped key fails loudly instead of silently
      // deriving a different key.
      if (decoded.toString("base64").replace(/=+$/, "") === normalized.replace(/=+$/, "")) {
        key = decoded;
      }
    } catch {
      key = null;
    }
  }

  if (!key || key.length !== 32) {
    throw new ConnectionsSetupError(
      "Connections vault is misconfigured: CONNECTIONS_ENCRYPTION_KEY must decode to exactly 32 bytes " +
        "(base64-encoded 32-byte key from `openssl rand -base64 32`, or 64 hex characters). " +
        "Fix the server environment variable, then redeploy."
    );
  }
  return key;
}

const FORMAT_VERSION = "v1";

/** Encrypt a secret for storage. Throws ConnectionsSetupError if unconfigured. */
export function encryptSecret(plain: string): string {
  if (!plain) throw new Error("encryptSecret: secret must not be empty");
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    FORMAT_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/** Decrypt a secret produced by encryptSecret. Throws on tamper/format errors. */
export function decryptSecret(enc: string): string {
  const key = getEncryptionKey();
  const parts = typeof enc === "string" ? enc.split(".") : [];
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error("decryptSecret: unrecognized encrypted secret format");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

/**
 * Load and decrypt a user's saved connection for server-side use.
 * Returns null (never throws) when the vault env is absent, the table/row
 * does not exist, or the stored secret cannot be decrypted — callers treat
 * null as "not connected" and surface an honest setup/connect message.
 */
export async function getConnectionSecret(
  userId: string,
  provider: ConnectionProvider
): Promise<{ instanceUrl: string | null; secret: string } | null> {
  if (!userId || !isConnectionProvider(provider)) return null;
  if (connectionsSetupError()) return null;

  const admin = createAdminClient();
  if (!admin) return null;

  try {
    const { data, error } = await admin
      .from("ppal_connections")
      .select("instance_url, encrypted_secret")
      .eq("user_id", userId)
      .eq("provider", provider)
      .maybeSingle();
    if (error || !data?.encrypted_secret) return null;
    return {
      instanceUrl: (data.instance_url as string | null) ?? null,
      secret: decryptSecret(data.encrypted_secret as string),
    };
  } catch {
    // Table missing (migration not applied), network failure, or decrypt
    // failure (e.g. key rotated). Fail honest: report "not connected"
    // rather than crashing the caller. Never log the secret or ciphertext.
    return null;
  }
}

// ─── SSRF guard for user-supplied instance URLs ──────────────────────────────

const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata",
  "instance-data",
  "instance-data-compute",
]);

function isLoopbackHostname(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "127.0.0.1";
}

/** Parse a dotted-quad IPv4 host; returns octets or null. */
function parseIpv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const octets = m.slice(1).map(Number);
  return octets.every((o) => o >= 0 && o <= 255) ? octets : null;
}

function isBlockedIpv4([a, b]: number[]): boolean {
  if (a === 0) return true; // 0.0.0.0/8 "this host"
  if (a === 10) return true; // private
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local incl. cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0) return true; // 192.0.0.0/24 + TEST-NET-1 192.0.2.0/24 handled below via b check widened
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking 198.18.0.0/15
  if (a === 198 && b === 51) return true; // TEST-NET-2
  if (a === 203 && b === 0) return true; // TEST-NET-3 203.0.113.0/24 (203.0.x blocked wholesale, fine)
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

function isBlockedIpv6(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "::" || h === "::1") return true; // unspecified / loopback
  if (h.startsWith("fe8") || h.startsWith("fe9") || h.startsWith("fea") || h.startsWith("feb")) {
    return true; // fe80::/10 link-local
  }
  if (h.startsWith("fc") || h.startsWith("fd")) return true; // fc00::/7 unique-local
  if (h.startsWith("2001:db8")) return true; // documentation
  if (h.startsWith("ff")) return true; // multicast
  // IPv4-mapped / compatible forms: ::ffff:127.0.0.1 etc. WHATWG URL keeps
  // the mapped form as hex groups (::ffff:7f00:1), so check both.
  const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(h);
  if (mapped) {
    const octets = parseIpv4(mapped[1]);
    return octets ? isBlockedIpv4(octets) : true;
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isBlockedIpv4([hi >> 8, hi & 0xff, lo >> 8, lo & 0xff]);
  }
  return false;
}

/**
 * Validate a user-supplied instance URL before any server-side fetch to it.
 * https only (http allowed for localhost in non-production so self-hosted
 * dev instances work); blocks private/loopback/link-local/reserved IPs,
 * cloud metadata hosts, *.local / *.internal names, and embedded credentials.
 *
 * Note: this validates the literal host. It does not resolve DNS, so a
 * public hostname that resolves to a private address (rebinding) is not
 * caught here; fetches must also refuse redirects (see ping/n8n helpers).
 */
export function assertSafeInstanceUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid instance URL: "${url}" is not a valid URL. Use a full URL like https://your-instance.example.com`);
  }

  if (parsed.username || parsed.password) {
    throw new Error("Instance URL must not contain embedded credentials (user:password@host). Paste the API key in the API key field instead.");
  }

  // WHATWG URL normalizes obfuscated IPv4 forms (0x7f000001, 2130706433,
  // 0177.0.0.1) to dotted-quad, and brackets IPv6 hosts.
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isProd = process.env.NODE_ENV === "production";
  const loopback = isLoopbackHostname(host);

  if (parsed.protocol !== "https:") {
    const devLocalHttp = parsed.protocol === "http:" && loopback && !isProd;
    if (!devLocalHttp) {
      throw new Error(
        `Instance URL must use https (got ${parsed.protocol}//). ` +
          (isProd
            ? "Plain http and localhost instances are not reachable from production."
            : "http is only allowed for localhost in development.")
      );
    }
  }

  if (loopback) {
    if (isProd) {
      throw new Error("Instance URL points at localhost, which is not reachable from production. Use your instance's public https URL.");
    }
    return parsed; // dev-only local instance (http or https)
  }

  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error(`Instance URL host "${host}" is not allowed (internal/metadata hostname). Use your instance's public https URL.`);
  }

  const ipv4 = parseIpv4(host);
  if (ipv4 && isBlockedIpv4(ipv4)) {
    throw new Error(`Instance URL host ${host} is a private, loopback, link-local, or reserved IP address and is not allowed. Use your instance's public https URL.`);
  }
  if (host.includes(":") && isBlockedIpv6(host)) {
    throw new Error(`Instance URL host ${host} is a private, loopback, link-local, or reserved IP address and is not allowed. Use your instance's public https URL.`);
  }

  return parsed;
}

/** Normalized base URL (no trailing slash, no query/fragment) for API calls. */
export function instanceBaseUrl(url: string): string {
  const parsed = assertSafeInstanceUrl(url);
  const path = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${path}`;
}

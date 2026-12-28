import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONNECTION_PROVIDERS,
  ConnectionsSetupError,
  connectionsSetupError,
  decryptSecret,
  encryptSecret,
  getConnectionSecret,
  isConnectionProvider,
} from "@/lib/connections/vault";

const TEST_KEY_B64 = randomBytes(32).toString("base64");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("connections vault crypto", () => {
  it("roundtrips a secret with a base64 32-byte key", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", TEST_KEY_B64);
    const enc = encryptSecret("sk-test-secret-value");
    expect(enc).not.toContain("sk-test-secret-value");
    expect(enc.startsWith("v1.")).toBe(true);
    expect(decryptSecret(enc)).toBe("sk-test-secret-value");
  });

  it("roundtrips with a hex 32-byte key and unicode secrets", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
    const secret = "pässwörd-🔑-with spaces";
    expect(decryptSecret(encryptSecret(secret))).toBe(secret);
  });

  it("produces different ciphertexts for the same secret (random IV)", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", TEST_KEY_B64);
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("rejects tampered ciphertext", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", TEST_KEY_B64);
    const enc = encryptSecret("secret");
    const parts = enc.split(".");
    const data = Buffer.from(parts[3], "base64url");
    data[0] ^= 0xff;
    parts[3] = data.toString("base64url");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });

  it("rejects decryption under a different key", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", TEST_KEY_B64);
    const enc = encryptSecret("secret");
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    expect(() => decryptSecret(enc)).toThrow();
  });

  it("throws an honest setup error naming the env var when the key is missing", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", "");
    expect(() => encryptSecret("secret")).toThrow(ConnectionsSetupError);
    expect(() => encryptSecret("secret")).toThrow(/CONNECTIONS_ENCRYPTION_KEY/);
    expect(connectionsSetupError()).toMatch(/CONNECTIONS_ENCRYPTION_KEY/);
  });

  it("throws a setup error when the key does not decode to 32 bytes", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", Buffer.from("too-short").toString("base64"));
    expect(() => encryptSecret("secret")).toThrow(/CONNECTIONS_ENCRYPTION_KEY/);
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", "not!!base64!!");
    expect(() => encryptSecret("secret")).toThrow(/CONNECTIONS_ENCRYPTION_KEY/);
  });

  it("reports the service-role setup error when only the encryption key is set", () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", TEST_KEY_B64);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(connectionsSetupError()).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("getConnectionSecret returns null (does not crash) when env is absent", async () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(getConnectionSecret("user-1", "n8n")).resolves.toBeNull();
  });
});

describe("connection providers", () => {
  it("matches the interface contract exactly", () => {
    expect([...CONNECTION_PROVIDERS]).toEqual([
      "n8n", "anthropic", "openai", "openrouter", "hubspot", "twenty",
      "salesforce", "composio", "apollo", "smartlead", "instantly",
    ]);
    expect(isConnectionProvider("n8n")).toBe(true);
    expect(isConnectionProvider("slack")).toBe(false);
    expect(isConnectionProvider(undefined)).toBe(false);
  });
});

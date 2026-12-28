import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSafeInstanceUrl, instanceBaseUrl } from "@/lib/connections/vault";
import { GET as pushGet, POST as pushPost } from "@/app/api/n8n/push/route";
import { GET as connectGet, POST as connectPost } from "@/app/api/n8n/connect/route";
import { POST as deployPost } from "@/app/api/n8n/deploy/route";
import { GET as connectionsGet, POST as connectionsPost } from "@/app/api/connections/route";
import { POST as connectionsTestPost } from "@/app/api/connections/test/route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("assertSafeInstanceUrl", () => {
  it("allows public https instance URLs", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(assertSafeInstanceUrl("https://myinstance.app.n8n.cloud").hostname)
      .toBe("myinstance.app.n8n.cloud");
    expect(assertSafeInstanceUrl("https://n8n.example.com:5678/path").port).toBe("5678");
    expect(instanceBaseUrl("https://n8n.example.com/sub/")).toBe("https://n8n.example.com/sub");
  });

  it("blocks plain http for public hosts", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertSafeInstanceUrl("http://n8n.example.com")).toThrow(/https/);
    vi.stubEnv("NODE_ENV", "development");
    expect(() => assertSafeInstanceUrl("http://n8n.example.com")).toThrow(/https/);
  });

  it("blocks cloud metadata and link-local addresses", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertSafeInstanceUrl("https://169.254.169.254/latest/meta-data")).toThrow(/not allowed/);
    expect(() => assertSafeInstanceUrl("https://metadata.google.internal/computeMetadata/v1")).toThrow(/not allowed/);
    expect(() => assertSafeInstanceUrl("https://[fe80::1]/")).toThrow(/not allowed/);
  });

  it("blocks private and reserved IPv4 ranges", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const host of [
      "10.0.0.5", "10.255.255.1", "172.16.0.1", "172.31.255.255",
      "192.168.1.10", "100.64.0.1", "0.0.0.0", "224.0.0.1", "198.18.0.1",
    ]) {
      expect(() => assertSafeInstanceUrl(`https://${host}/`), host).toThrow(/not allowed/);
    }
  });

  it("blocks obfuscated loopback IPs that the URL parser normalizes", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const url of [
      "https://2130706433/",        // 127.0.0.1 as integer
      "https://0x7f000001/",        // 127.0.0.1 as hex
      "https://0177.0.0.1/",        // 127.0.0.1 as octal
      "https://[::ffff:127.0.0.1]/",// IPv4-mapped loopback
      "https://[::1]/",
      "https://[fd00::1]/",         // unique-local
    ]) {
      expect(() => assertSafeInstanceUrl(url), url).toThrow();
    }
  });

  it("blocks localhost in production but allows it in development", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertSafeInstanceUrl("http://localhost:5678")).toThrow();
    expect(() => assertSafeInstanceUrl("https://localhost:5678")).toThrow(/localhost/);
    expect(() => assertSafeInstanceUrl("https://127.0.0.1:5678")).toThrow();

    vi.stubEnv("NODE_ENV", "development");
    expect(assertSafeInstanceUrl("http://localhost:5678").hostname).toBe("localhost");
    expect(assertSafeInstanceUrl("http://127.0.0.1:5678").hostname).toBe("127.0.0.1");
  });

  it("blocks embedded credentials and internal hostnames", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertSafeInstanceUrl("https://user:pass@n8n.example.com")).toThrow(/credentials/);
    expect(() => assertSafeInstanceUrl("https://n8n.corp.internal")).toThrow(/not allowed/);
    expect(() => assertSafeInstanceUrl("https://printer.local")).toThrow(/not allowed/);
  });

  it("rejects garbage and non-http schemes", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertSafeInstanceUrl("not a url")).toThrow(/Invalid instance URL/);
    expect(() => assertSafeInstanceUrl("ftp://n8n.example.com")).toThrow(/https/);
    expect(() => assertSafeInstanceUrl("file:///etc/passwd")).toThrow();
  });
});

function jsonRequest(path: string, body: unknown = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("n8n + connections routes require auth", () => {
  it("401s unauthenticated n8n push/connect/deploy (no session in test env)", async () => {
    // No Supabase session cookies exist here, so getSession() yields null.
    expect((await pushPost(jsonRequest("/api/n8n/push", { workflowJson: "{}" }))).status).toBe(401);
    expect((await pushGet()).status).toBe(401);
    expect((await connectGet()).status).toBe(401);
    expect((await connectPost()).status).toBe(401);
    expect((await deployPost()).status).toBe(401);
  });

  it("503s connections routes with the setup message when vault env is absent", async () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", "");
    const res = await connectionsGet();
    expect(res.status).toBe(503);
    const data = (await res.json()) as { configured: boolean; error: string };
    expect(data.configured).toBe(false);
    expect(data.error).toMatch(/CONNECTIONS_ENCRYPTION_KEY/);

    const testRes = await connectionsTestPost(
      jsonRequest("/api/connections/test", { provider: "n8n" })
    );
    expect(testRes.status).toBe(503);
  });

  it("401s connections routes when the vault is configured but no session", async () => {
    vi.stubEnv("CONNECTIONS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-placeholder");
    // Anon key intentionally absent: getSession() cannot authenticate.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect((await connectionsGet()).status).toBe(401);
    expect(
      (await connectionsPost(jsonRequest("/api/connections", { provider: "n8n" }))).status
    ).toBe(401);
  });
});

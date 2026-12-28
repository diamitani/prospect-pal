import { describe, expect, it, vi } from "vitest";
import { createTwentyClient, TwentyApiError } from "@/lib/crm/twenty";

const INSTANCE = "https://crm.example.com";
const KEY = "twenty-test-key";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("twenty client SSRF guard", () => {
  it.each([
    "http://crm.example.com",
    "https://169.254.169.254",
    "https://10.0.0.5",
    "https://192.168.1.10",
    "https://metadata.google.internal",
    "https://user:pass@crm.example.com",
    "not-a-url",
  ])("rejects unsafe instance URL %s", (instanceUrl) => {
    expect(() =>
      createTwentyClient({ instanceUrl, apiKey: KEY, fetchImpl: vi.fn() as never })
    ).toThrow();
  });

  it("accepts a public https instance and normalizes the base URL", () => {
    const client = createTwentyClient({
      instanceUrl: "https://crm.example.com/",
      apiKey: KEY,
      fetchImpl: vi.fn() as never,
    });
    expect(client.baseUrl).toBe("https://crm.example.com");
  });
});

describe("twenty dedupe search", () => {
  it("searches people by exact email with bearer auth and no redirects", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: {
          people: [
            {
              id: "person-1",
              name: { firstName: "Dana", lastName: "Lee" },
              emails: { primaryEmail: "dana@acme.io" },
              jobTitle: "VP Engineering",
              companyId: "company-1",
            },
          ],
        },
      })
    );
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const person = await client.searchPersonByEmail("Dana@Acme.io");
    expect(person?.id).toBe("person-1");
    expect(person?.email).toBe("dana@acme.io");

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/rest/people?filter=");
    expect(decodeURIComponent(url)).toContain("emails.primaryEmail[eq]:dana@acme.io");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(init.redirect).toBe("error");
  });

  it("returns null when the only hit is a different email (no fuzzy dedupe)", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: { people: [{ id: "p2", emails: { primaryEmail: "other@acme.io" } }] },
      })
    );
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.searchPersonByEmail("dana@acme.io")).toBeNull();
  });

  it("searches companies by domain and matches the normalized domain", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: {
          companies: [
            { id: "c1", name: "Acme", domainName: { primaryLinkUrl: "https://www.acme.io" } },
            { id: "c2", name: "Acme Clone", domainName: { primaryLinkUrl: "https://acme.io.evil.com" } },
          ],
        },
      })
    );
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const company = await client.searchCompanyByDomain("https://acme.io/pricing");
    expect(company?.id).toBe("c1");
    const [url] = fetchImpl.mock.calls[0] as unknown as [string];
    expect(decodeURIComponent(url)).toContain("domainName.primaryLinkUrl[like]:%acme.io%");
  });
});

describe("twenty upsert", () => {
  it("creates company + person when neither exists", async () => {
    const calls: Array<[string, RequestInit]> = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push([url, init]);
      if (url.includes("/rest/companies?filter=")) return jsonResponse({ data: { companies: [] } });
      if (url.endsWith("/rest/companies"))
        return jsonResponse({ data: { createCompany: { id: "c-new", name: "Acme" } } });
      if (url.includes("/rest/people?filter=")) return jsonResponse({ data: { people: [] } });
      if (url.endsWith("/rest/people"))
        return jsonResponse({
          data: { createPerson: { id: "p-new", emails: { primaryEmail: "dana@acme.io" } } },
        });
      throw new Error(`unexpected ${url}`);
    });
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await client.upsertLead({
      email: "dana@acme.io",
      firstName: "Dana",
      lastName: "Lee",
      jobTitle: "VP Engineering",
      companyName: "Acme",
    });
    expect(result.duplicate).toBe(false);
    expect(result.person.record.id).toBe("p-new");
    expect(result.company?.record.id).toBe("c-new");

    const createPerson = calls.find(([u]) => u.endsWith("/rest/people"));
    const body = JSON.parse(String(createPerson?.[1].body));
    expect(body.emails.primaryEmail).toBe("dana@acme.io");
    expect(body.name).toEqual({ firstName: "Dana", lastName: "Lee" });
    expect(body.companyId).toBe("c-new");
  });

  it("updates instead of creating when the person already exists (dedupe hit)", async () => {
    const calls: Array<[string, RequestInit]> = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push([url, init]);
      if (url.includes("/rest/people?filter="))
        return jsonResponse({
          data: { people: [{ id: "p-old", emails: { primaryEmail: "dana@acme.io" } }] },
        });
      if (url.endsWith("/rest/people/p-old"))
        return jsonResponse({
          data: { updatePerson: { id: "p-old", emails: { primaryEmail: "dana@acme.io" } } },
        });
      throw new Error(`unexpected ${url}`);
    });
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await client.upsertPerson({ email: "dana@acme.io", jobTitle: "CTO" });
    expect(result.existed).toBe(true);
    expect(result.record.id).toBe("p-old");
    expect(calls.some(([u, i]) => u.endsWith("/rest/people") && i.method === "POST")).toBe(false);
    const patch = calls.find(([u]) => u.endsWith("/rest/people/p-old"));
    expect(patch?.[1].method).toBe("PATCH");
  });

  it("surfaces Twenty API errors with status", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ message: "Invalid API key" }, 401)
    );
    const client = createTwentyClient({
      instanceUrl: INSTANCE,
      apiKey: KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(client.searchPersonByEmail("dana@acme.io")).rejects.toMatchObject({
      name: "TwentyApiError",
      status: 401,
    });
    await expect(client.searchPersonByEmail("dana@acme.io")).rejects.toBeInstanceOf(
      TwentyApiError
    );
  });
});

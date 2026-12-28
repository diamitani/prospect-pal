/**
 * Twenty CRM direct client (connect-your-instance).
 *
 * Talks to the user's own Twenty instance (instance URL + API key from the
 * connections vault) over Twenty's REST API:
 *   GET    {base}/rest/people?filter=emails.primaryEmail[eq]:{email}
 *   GET    {base}/rest/companies?filter=domainName.primaryLinkUrl[like]:%{domain}%
 *   POST   {base}/rest/companies          PATCH {base}/rest/companies/{id}
 *   POST   {base}/rest/people             PATCH {base}/rest/people/{id}
 * Auth: Authorization: Bearer <api key>.
 *
 * SSRF: the instance URL is validated with assertSafeInstanceUrl from the
 * connections vault before any fetch, and redirects are refused so a public
 * URL cannot bounce the request somewhere internal.
 */
import { assertSafeInstanceUrl, instanceBaseUrl } from "@/lib/connections/vault";

export interface TwentyClientOptions {
  instanceUrl: string;
  apiKey: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
}

export interface TwentyPerson {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  jobTitle: string | null;
  companyId: string | null;
  raw: Record<string, unknown>;
}

export interface TwentyCompany {
  id: string;
  name: string | null;
  domain: string | null;
  raw: Record<string, unknown>;
}

export interface UpsertPersonInput {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  jobTitle?: string | null;
  companyId?: string | null;
}

export interface UpsertCompanyInput {
  name: string;
  domain?: string | null;
}

export interface UpsertResult<T> {
  record: T;
  /** true when an existing record was found (dedupe hit) and updated. */
  existed: boolean;
}

type Json = Record<string, unknown>;

function isObj(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Twenty REST wraps payloads as { data: { people: [...] } } / { data: { createPerson: {...} } }; tolerate bare shapes too. */
function unwrapList(payload: unknown, key: string): Json[] {
  if (Array.isArray(payload)) return payload.filter(isObj);
  if (!isObj(payload)) return [];
  const data = isObj(payload.data) ? payload.data : payload;
  const list = data[key];
  if (Array.isArray(list)) return list.filter(isObj);
  // GraphQL-ish edges fallback
  if (isObj(list) && Array.isArray(list.edges)) {
    return list.edges
      .map((e) => (isObj(e) && isObj(e.node) ? e.node : null))
      .filter((n): n is Json => !!n);
  }
  return [];
}

function unwrapRecord(payload: unknown, keys: string[]): Json | null {
  if (!isObj(payload)) return null;
  const data = isObj(payload.data) ? payload.data : payload;
  for (const key of keys) {
    if (isObj(data[key])) return data[key];
  }
  return typeof data.id === "string" ? data : null;
}

function mapPerson(raw: Json): TwentyPerson {
  const name = isObj(raw.name) ? raw.name : {};
  const emails = isObj(raw.emails) ? raw.emails : {};
  return {
    id: String(raw.id ?? ""),
    email: str(emails.primaryEmail) || str(raw.email),
    firstName: str(name.firstName),
    lastName: str(name.lastName),
    jobTitle: str(raw.jobTitle),
    companyId: str(raw.companyId),
    raw,
  };
}

function mapCompany(raw: Json): TwentyCompany {
  const domainName = isObj(raw.domainName) ? raw.domainName : {};
  return {
    id: String(raw.id ?? ""),
    name: str(raw.name),
    domain: str(domainName.primaryLinkUrl) || str(raw.domain),
    raw,
  };
}

export function normalizeDomainInput(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

export class TwentyApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TwentyApiError";
    this.status = status;
  }
}

export interface TwentyClient {
  baseUrl: string;
  searchPersonByEmail(email: string): Promise<TwentyPerson | null>;
  searchCompanyByDomain(domain: string): Promise<TwentyCompany | null>;
  upsertCompany(input: UpsertCompanyInput): Promise<UpsertResult<TwentyCompany>>;
  upsertPerson(input: UpsertPersonInput): Promise<UpsertResult<TwentyPerson>>;
  /** Dedupe-aware lead upsert: company by domain first, then person by email. */
  upsertLead(input: {
    email: string;
    firstName?: string | null;
    lastName?: string | null;
    jobTitle?: string | null;
    companyName?: string | null;
    domain?: string | null;
  }): Promise<{
    person: UpsertResult<TwentyPerson>;
    company: UpsertResult<TwentyCompany> | null;
    duplicate: boolean;
  }>;
}

export function createTwentyClient(options: TwentyClientOptions): TwentyClient {
  // SSRF guard first — throws on private/metadata/http instance URLs.
  assertSafeInstanceUrl(options.instanceUrl);
  const baseUrl = instanceBaseUrl(options.instanceUrl);
  if (!options.apiKey) throw new Error("Twenty API key is required");
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request(path: string, init: RequestInit = {}): Promise<unknown> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      redirect: "error",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail =
        (isObj(payload) && (str(payload.message) || str(payload.error))) ||
        `Twenty API returned ${res.status}`;
      throw new TwentyApiError(res.status, detail);
    }
    return payload;
  }

  async function searchPersonByEmail(email: string): Promise<TwentyPerson | null> {
    const normalized = email.trim().toLowerCase();
    const filter = `emails.primaryEmail[eq]:${normalized}`;
    const payload = await request(
      `/rest/people?filter=${encodeURIComponent(filter)}&limit=1`
    );
    const people = unwrapList(payload, "people").map(mapPerson);
    // Belt and braces: only treat an exact email match as a dedupe hit.
    return people.find((p) => p.email?.toLowerCase() === normalized) ?? null;
  }

  async function searchCompanyByDomain(domain: string): Promise<TwentyCompany | null> {
    const normalized = normalizeDomainInput(domain);
    if (!normalized) return null;
    const filter = `domainName.primaryLinkUrl[like]:%${normalized}%`;
    const payload = await request(
      `/rest/companies?filter=${encodeURIComponent(filter)}&limit=5`
    );
    const companies = unwrapList(payload, "companies").map(mapCompany);
    return (
      companies.find((c) => c.domain && normalizeDomainInput(c.domain) === normalized) ??
      null
    );
  }

  async function upsertCompany(
    input: UpsertCompanyInput
  ): Promise<UpsertResult<TwentyCompany>> {
    const domain = input.domain ? normalizeDomainInput(input.domain) : null;
    const existing = domain ? await searchCompanyByDomain(domain) : null;
    const body: Json = { name: input.name };
    if (domain) body.domainName = { primaryLinkUrl: `https://${domain}` };
    if (existing) {
      const payload = await request(`/rest/companies/${encodeURIComponent(existing.id)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      const record = unwrapRecord(payload, ["updateCompany", "company"]) || existing.raw;
      return { record: mapCompany(record), existed: true };
    }
    const payload = await request(`/rest/companies`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const record = unwrapRecord(payload, ["createCompany", "company"]);
    if (!record) throw new TwentyApiError(502, "Twenty createCompany returned no record");
    return { record: mapCompany(record), existed: false };
  }

  async function upsertPerson(
    input: UpsertPersonInput
  ): Promise<UpsertResult<TwentyPerson>> {
    const email = input.email.trim().toLowerCase();
    const existing = await searchPersonByEmail(email);
    const body: Json = {
      emails: { primaryEmail: email },
    };
    if (input.firstName || input.lastName) {
      body.name = {
        firstName: input.firstName || "",
        lastName: input.lastName || "",
      };
    }
    if (input.jobTitle) body.jobTitle = input.jobTitle;
    if (input.companyId) body.companyId = input.companyId;

    if (existing) {
      const payload = await request(`/rest/people/${encodeURIComponent(existing.id)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      const record = unwrapRecord(payload, ["updatePerson", "person"]) || existing.raw;
      return { record: mapPerson(record), existed: true };
    }
    const payload = await request(`/rest/people`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const record = unwrapRecord(payload, ["createPerson", "person"]);
    if (!record) throw new TwentyApiError(502, "Twenty createPerson returned no record");
    return { record: mapPerson(record), existed: false };
  }

  return {
    baseUrl,
    searchPersonByEmail,
    searchCompanyByDomain,
    upsertCompany,
    upsertPerson,
    async upsertLead(input) {
      const domain =
        input.domain || (input.email.includes("@") ? input.email.split("@")[1] : null);
      let company: UpsertResult<TwentyCompany> | null = null;
      if (input.companyName) {
        company = await upsertCompany({ name: input.companyName, domain });
      } else if (domain) {
        const found = await searchCompanyByDomain(domain);
        if (found) company = { record: found, existed: true };
      }
      const person = await upsertPerson({
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        jobTitle: input.jobTitle,
        companyId: company?.record.id || null,
      });
      return { person, company, duplicate: person.existed };
    },
  };
}

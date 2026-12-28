import { afterEach, describe, expect, it, vi } from "vitest";
import { claudeProviders } from "@/lib/mcp/claude-provider";
import { generateApiKey, hashKey } from "@/lib/mcp/auth";
import { executeMcpToolCall, handleMcp } from "@/lib/mcp/http";
import { AGENT_SLUG, DEMO_NOTICE, stubProviders } from "@/lib/mcp/steps";
import { MemoryStore } from "@/lib/mcp/store.memory";
import { GET } from "@/app/api/mcp/route";

type Demoish = { demo?: unknown; _demo_notice?: unknown };

function expectDemo(value: unknown) {
  const v = value as Demoish;
  expect(v.demo).toBe(true);
  expect(v._demo_notice).toBe(DEMO_NOTICE);
  expect(String(v._demo_notice)).toContain("nothing was sent or enrolled");
}

const researchInput = {
  company: "Example Co",
  domain: "example.com",
  prospect: { name: "Jamie Example", title: "VP Sales" },
  yourProducts: "Widgets",
  valueProposition: "Better widgets",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("stub provider: every response is labeled demo", () => {
  it("labels all outbound/n8n stub methods demo:true with a notice", async () => {
    expectDemo(await stubProviders.identifySignals({ icp: "B2B SaaS" } as never));
    expectDemo(
      await stubProviders.buildCompanyList({ source: "spreadsheet" } as never)
    );
    expectDemo(
      await stubProviders.findContacts({
        method: "enrichment_platform",
        personas: ["VP Sales"],
        enrichmentProvider: "apollo",
      } as never)
    );
    expectDemo(await stubProviders.researchProspect(researchInput as never));
    expectDemo(
      await stubProviders.writeEmail({
        brief: { signalInduced: "x" },
        format: "full_email",
        firstName: "Jamie",
      } as never)
    );
    expectDemo(
      await stubProviders.n8nArchitectAndDeploy({
        intent: "signal to enroll",
      } as never)
    );
    expectDemo(
      await stubProviders.n8nInspectExecutions({ question: "snapshot" } as never)
    );
    const composio = (await stubProviders.composioConnectIntegration({
      appId: "hubspot",
      mode: "status",
    } as never)) as Demoish & { composioConfigured?: boolean };
    // Real Composio (configured) is not demo; unconfigured stub status is.
    if (!composio.composioConfigured) expectDemo(composio);
  });

  it("demo enroll is demo_not_sent with enrolled: 0, never fake success", async () => {
    const out = (await stubProviders.enroll({
      route: "sequencer",
      sequencerId: "seq_1",
      contacts: [{ email: "a@example.com", body: "hi" }],
    })) as Record<string, unknown>;
    expectDemo(out);
    expect(out.status).toBe("demo_not_sent");
    expect(out.enrolled).toBe(0);
    expect(out.wouldEnroll).toBe(1);
    expect(out.sequencerContacted).toBe(false);
  });

  it("demo contacts/companies claim no verification or CRM check", async () => {
    const contacts = (await stubProviders.findContacts({
      method: "enrichment_platform",
      personas: ["VP Sales"],
    } as never)) as {
      mxVerification: string;
      providerContacted: boolean;
      contacts: Array<{ mxVerified: boolean }>;
    };
    expect(contacts.mxVerification).toContain("not checked");
    expect(contacts.providerContacted).toBe(false);
    expect(contacts.contacts.every((c) => c.mxVerified === false)).toBe(true);

    const companies = (await stubProviders.buildCompanyList({
      source: "crm",
    } as never)) as { crmDedupeShield: string };
    expect(companies.crmDedupeShield).toContain("not checked");
  });

  it("demo research does not present fiction as detected facts", async () => {
    const brief = await stubProviders.researchProspect(researchInput as never);
    expectDemo(brief);
    expect(brief.signalInduced).toContain("not researched or verified");
    expect(brief.signalInduced).not.toContain("Explicit trigger detected");
    expect(brief.companyOverview).toContain("Demo sample, not researched");
  });

  it("demo n8n telemetry/architect admit sample/spec-only", async () => {
    const inspect = (await stubProviders.n8nInspectExecutions({
      question: "snapshot",
    } as never)) as { mode: string; answer: string };
    expect(inspect.mode).toBe("demo_sample_data");
    expect(inspect.answer).toContain("not your n8n instance");

    const architect = (await stubProviders.n8nArchitectAndDeploy({
      intent: "signal to enroll",
    } as never)) as { deployed: boolean; deployStatus: string };
    expect(architect.deployed).toBe(false);
    expect(architect.deployStatus).toBe("spec_only_not_deployed");
  });
});

describe("real Claude provider (BYOK) is not labeled demo; fallback is", () => {
  it("successful Claude research/write carry no demo fields", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        system?: string;
      };
      const text = body.system?.includes("research briefs")
        ? JSON.stringify({
            companyOverview: "Real overview",
            prospectOverview: "Real prospect",
            signalInduced: "Real signal",
            signalDeduced: "Real deduction",
            products: "Widgets",
            valueProposition: "Better widgets",
            demo: true,
            _demo_notice: "model echoed this",
          })
        : "Subject: Hello\n\nHi Jamie,\n\nReal body.";
      return {
        ok: true,
        json: async () => ({ content: [{ type: "text", text }] }),
        text: async () => text,
      } as Response;
    });
    const providers = claudeProviders(fetchImpl as never);

    const brief = await providers.researchProspect(researchInput as never);
    expect(brief.companyOverview).toBe("Real overview");
    expect(brief.demo).toBeUndefined();
    expect(brief._demo_notice).toBeUndefined();

    const email = await providers.writeEmail({
      brief: { ...brief },
      format: "full_email",
      firstName: "Jamie",
    } as never);
    expect(email.body).toContain("Real body");
    expect(email.demo).toBeUndefined();
    expect(email._demo_notice).toBeUndefined();
  });

  it("Claude failure falls back to labeled demo output", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
    const providers = claudeProviders((async () => {
      throw new Error("network down");
    }) as never);
    expectDemo(await providers.researchProspect(researchInput as never));
    expectDemo(
      await providers.writeEmail({
        brief: {},
        format: "body_only",
      } as never)
    );
    // Non-Claude steps stay demo even with a key configured.
    expectDemo(await providers.identifySignals({ icp: "B2B SaaS" } as never));
  });
});

describe("enroll_outreach envelope through approval gate", () => {
  async function approvedEnroll(providers: typeof stubProviders) {
    const store = new MemoryStore();
    await store.grantEntitlement("user-1", AGENT_SLUG);
    const ctx = { userId: "user-1", store, providers };
    const staged = await executeMcpToolCall(ctx, "enroll_outreach", {
      route: "sequencer",
      sequencerId: "seq_1",
      contacts: [{ email: "a@example.com", body: "hi" }],
    });
    const stagedJson = JSON.parse(staged.content[0].text) as {
      status: string;
      approvalId: string;
    };
    expect(stagedJson.status).toBe("pending_approval");
    await store.decideApproval(stagedJson.approvalId, "approved");
    const executed = await executeMcpToolCall(ctx, "enroll_outreach", {
      route: "sequencer",
      approvalId: stagedJson.approvalId,
    });
    return JSON.parse(executed.content[0].text) as Record<string, unknown>;
  }

  it("demo provider result reads demo_not_sent at the top level, not sent", async () => {
    const out = await approvedEnroll(stubProviders);
    expect(out.status).toBe("demo_not_sent");
    expect(out.demo).toBe(true);
    expect(out._demo_notice).toBe(DEMO_NOTICE);
  });

  it("real provider result reads sent with no demo labeling", async () => {
    const realProviders = {
      ...stubProviders,
      enroll: async () => ({ enrolled: 1, sequencerId: "seq_1" }),
    };
    const out = await approvedEnroll(realProviders as never);
    expect(out.status).toBe("sent");
    expect(out.demo).toBeUndefined();
  });
});

describe("unauthenticated GET /api/mcp manifest", () => {
  it("contains no demo/public API key and explains demo mode", async () => {
    const res = GET();
    const text = await res.text();
    expect(text).not.toMatch(/sg_live_[A-Za-z0-9_-]{8,}/);
    expect(text).not.toContain("demoKeyHeader");
    const json = JSON.parse(text) as Record<string, unknown>;
    expect(String(json.demoMode)).toContain("demo:true");
    expect(String(json.auth)).toContain("No demo/public key");
    expect(text).toContain("<your-api-key>");
  });
});

describe("MCP auth: no public demo key; real keys and session demo mode work", () => {
  const callTool = (headers: Record<string, string> = {}) =>
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "identify_signals", arguments: { icp: "B2B SaaS" } },
      }),
    });

  it("rejects unauthenticated calls (no seeded demo key)", async () => {
    const res = await handleMcp(callTool(), {
      store: new MemoryStore(),
      providers: stubProviders,
      demoProviders: stubProviders,
      sessionUserId: null,
    });
    expect(res.status).toBe(401);
  });

  it("accepts a real sg_live_ key for an entitled user", async () => {
    const store = new MemoryStore();
    const { key } = generateApiKey();
    await store.insertApiKey({
      userId: "user-1",
      keyHash: hashKey(key),
      keyPrefix: key.slice(0, 12),
      name: "test",
    });
    await store.grantEntitlement("user-1", AGENT_SLUG);
    const res = await handleMcp(callTool({ authorization: `Bearer ${key}` }), {
      store,
      providers: stubProviders,
      demoProviders: stubProviders,
      sessionUserId: null,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(json.result.isError).toBeUndefined();
    expectDemo(JSON.parse(json.result.content[0].text));
  });

  it("signed-in session without entitlement gets demo:true stub output, no key needed", async () => {
    const res = await handleMcp(callTool(), {
      store: new MemoryStore(),
      providers: stubProviders,
      demoProviders: stubProviders,
      sessionUserId: "dashboard-user",
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(json.result.isError).toBeUndefined();
    expectDemo(JSON.parse(json.result.content[0].text));
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  buildAgentSkill,
  buildN8nWorkflow,
  DEFAULT_EMAIL_TEMPLATE,
  DEFAULT_SIGNAL_SOURCE,
  type CompilerIntake,
  type CompilerSequencer,
} from "@/lib/n8n-compiler";
import {
  buildTemplatePas,
  generateProspectPalRoutine,
  TEMPLATE_MODE_LABEL,
  type SectionToolSelection,
} from "@/lib/prospect-pal-generator";

const BASE: CompilerIntake = {
  companyName: "CloudVortex",
  offer: "Automated Kubernetes cost optimization reducing AWS bills by 35%",
  product: "CloudVortex",
  pain: "cloud bills keep climbing while nobody owns Kubernetes cost",
  icp: "Series A-C B2B SaaS, 50-500 employees, AWS EKS",
  personas: "VP of Engineering, Head of Infrastructure",
  triggers: "Hiring DevOps engineers",
  signalSource: DEFAULT_SIGNAL_SOURCE,
  emailTemplate: DEFAULT_EMAIL_TEMPLATE,
  sendMode: "approval",
};

interface Node {
  id: string;
  name: string;
  type: string;
  position: [number, number];
  parameters: Record<string, unknown>;
  credentials?: Record<string, { id: string; name: string }>;
  disabled?: boolean;
  notes?: string;
}

function nodes(wf: Record<string, unknown>): Node[] {
  return wf.nodes as Node[];
}
function nodeNames(wf: Record<string, unknown>): string[] {
  return nodes(wf).map((n) => n.name);
}
function findNode(wf: Record<string, unknown>, pattern: RegExp): Node {
  const node = nodes(wf).find((n) => pattern.test(n.name));
  if (!node) throw new Error(`node matching ${pattern} not found in ${nodeNames(wf)}`);
  return node;
}
function expectImportable(wf: Record<string, unknown>) {
  expect(wf.active).toBe(false);
  const names = nodeNames(wf);
  expect(new Set(names).size).toBe(names.length);
  const ids = nodes(wf).map((n) => n.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const node of nodes(wf)) {
    expect(node.position).toHaveLength(2);
    expect(typeof node.position[0]).toBe("number");
  }
  const connections = wf.connections as Record<
    string,
    { main: Array<Array<{ node: string }>> }
  >;
  for (const [from, conn] of Object.entries(connections)) {
    expect(names).toContain(from);
    for (const target of conn.main.flat()) expect(names).toContain(target.node);
  }
  // Linear chain: every node except the last points at the next node.
  for (let i = 0; i < names.length - 1; i++) {
    expect(connections[names[i]]?.main[0][0].node).toBe(names[i + 1]);
    expect(nodes(wf)[i].position[0]).toBeLessThan(nodes(wf)[i + 1].position[0]);
  }
}

describe("compiler honesty: CRM dedupe nodes", () => {
  it("HubSpot selection emits a real contacts/search dedupe node + drop node", () => {
    const wf = buildN8nWorkflow({ ...BASE, crm: "hubspot" });
    expectImportable(wf);
    const dedupe = findNode(wf, /HubSpot Dedupe/);
    expect(dedupe.type).toBe("n8n-nodes-base.httpRequest");
    expect(dedupe.parameters.method).toBe("POST");
    expect(dedupe.parameters.url).toBe(
      "https://api.hubapi.com/crm/v3/objects/contacts/search"
    );
    expect(String(dedupe.parameters.jsonBody)).toContain("filterGroups");
    expect(String(dedupe.parameters.jsonBody)).toContain("propertyName: 'email'");
    expect(dedupe.credentials?.httpHeaderAuth.name).toMatch(/HubSpot/);
    expect(nodeNames(wf)).toContain("Drop If Already in HubSpot");
  });

  it("Twenty selection emits a GraphQL people dedupe node against the instance env URL", () => {
    const wf = buildN8nWorkflow({ ...BASE, crm: "twenty" });
    expectImportable(wf);
    const dedupe = findNode(wf, /Twenty Dedupe/);
    expect(String(dedupe.parameters.url)).toContain("TWENTY_BASE_URL");
    expect(String(dedupe.parameters.url)).toContain("/graphql");
    expect(String(dedupe.parameters.jsonBody)).toContain("people(filter:");
    expect(String(dedupe.parameters.jsonBody)).toContain("primaryEmail");
    expect(dedupe.credentials?.httpHeaderAuth.name).toMatch(/Twenty API key/);
    expect(nodeNames(wf)).toContain("Drop If Already in Twenty");
  });

  it("Salesforce selection emits a SOQL contact query dedupe node", () => {
    const wf = buildN8nWorkflow({ ...BASE, crm: "salesforce" });
    expectImportable(wf);
    const dedupe = findNode(wf, /Salesforce Dedupe/);
    expect(String(dedupe.parameters.url)).toContain("SALESFORCE_INSTANCE_URL");
    expect(String(dedupe.parameters.url)).toContain("/services/data/v59.0/query");
    expect(String(dedupe.parameters.url)).toContain("SELECT Id, Email, AccountId FROM Contact");
    expect(dedupe.credentials?.httpHeaderAuth.name).toMatch(/Salesforce/);
  });

  it("different CRM selections produce different JSON; no CRM = no dedupe node", () => {
    const hubspot = JSON.stringify(buildN8nWorkflow({ ...BASE, crm: "hubspot" }));
    const twenty = JSON.stringify(buildN8nWorkflow({ ...BASE, crm: "twenty" }));
    const none = buildN8nWorkflow({ ...BASE });
    expect(hubspot).not.toBe(twenty);
    expect(nodeNames(none).some((n) => /Dedupe/.test(n))).toBe(false);
    expectImportable(none);
  });
});

describe("compiler honesty: sequencer enroll after approval gate", () => {
  it.each([
    ["smartlead", /Enroll in Smartlead/, "server.smartlead.ai/api/v1/campaigns", "SMARTLEAD_CAMPAIGN_ID"],
    ["instantly", /Enroll in Instantly/, "api.instantly.ai/api/v2/leads", "INSTANTLY_CAMPAIGN_ID"],
  ] as const)("%s emits enroll node after the Human Approval Gate", (sequencer, nameRe, urlPart, envPart) => {
    const wf = buildN8nWorkflow({ ...BASE, sequencer });
    expectImportable(wf);
    const names = nodeNames(wf);
    const gateIdx = names.indexOf("Human Approval Gate");
    const enroll = findNode(wf, nameRe);
    const enrollIdx = names.indexOf(enroll.name);
    expect(gateIdx).toBeGreaterThan(-1);
    expect(enrollIdx).toBe(gateIdx + 1);
    expect(findNode(wf, /Human Approval Gate/).type).toBe("n8n-nodes-base.wait");
    expect(String(enroll.parameters.url)).toContain(urlPart);
    expect(JSON.stringify(enroll.parameters)).toContain(envPart);
    // No live-send node sneaks in alongside the sequencer.
    expect(names).not.toContain("Send via Resend");
    const meta = wf.meta as { guardrails: { approvalBeforeEnroll: boolean } };
    expect(meta.guardrails.approvalBeforeEnroll).toBe(true);
  });

  it("draft-only ships the enroll node disabled", () => {
    const wf = buildN8nWorkflow({ ...BASE, sequencer: "smartlead", draftOnly: true });
    expect(findNode(wf, /Enroll in Smartlead/).disabled).toBe(true);
  });
});

describe("approval gate precedes every send/enroll node (all combos)", () => {
  const SEQUENCERS: Array<CompilerSequencer | undefined> = [
    undefined,
    "none",
    "smartlead",
    "instantly",
    "hubspot_seq",
    "lemlist",
  ];
  const SEND_MODES = ["approval", "send"] as const;

  it.each(
    SEQUENCERS.flatMap((sequencer) =>
      SEND_MODES.flatMap((sendMode) =>
        [false, true].map((draftOnly) => ({ sequencer, sendMode, draftOnly }))
      )
    )
  )(
    "sequencer=$sequencer sendMode=$sendMode draftOnly=$draftOnly: gate before any send/enroll",
    ({ sequencer, sendMode, draftOnly }) => {
      const wf = buildN8nWorkflow({ ...BASE, sequencer, sendMode, draftOnly });
      expectImportable(wf);
      const all = nodes(wf);
      const gateIdx = all.findIndex((n) => n.id === "pp-approval-gate");
      const sendEnroll = all.filter(
        (n) => n.id.startsWith("pp-send-") || n.id.startsWith("pp-enroll-")
      );
      const meta = wf.meta as {
        sendMode: string;
        guardrails: {
          humanApprovalRequired: boolean;
          approvalBeforeEnroll: boolean;
          approvalBeforeSend: boolean;
          draftOnly: boolean;
        };
      };
      expect(meta.guardrails.humanApprovalRequired).toBe(true);
      expect(meta.guardrails.draftOnly).toBe(draftOnly);
      for (const node of sendEnroll) {
        // The Human Approval Gate exists and sits immediately before it.
        expect(gateIdx).toBeGreaterThan(-1);
        expect(all.indexOf(node)).toBe(gateIdx + 1);
        expect(all[gateIdx].name).toBe("Human Approval Gate");
        // Draft-only ships the send/enroll node disabled; otherwise enabled.
        expect(node.disabled === true).toBe(draftOnly);
      }
      const hasSequencer = !!sequencer && sequencer !== "none";
      if (hasSequencer) {
        expect(sendEnroll).toHaveLength(1);
        expect(sendEnroll[0].id.startsWith("pp-enroll-")).toBe(true);
        expect(meta.sendMode).toBe("approval_then_enroll");
        expect(meta.guardrails.approvalBeforeEnroll).toBe(true);
      } else if (sendMode === "send") {
        // Latent path: no sequencer + send = Resend, but still gated.
        expect(sendEnroll.map((n) => n.id)).toEqual(["pp-send-resend"]);
        expect(meta.sendMode).toBe("approval_then_send");
        expect(meta.guardrails.approvalBeforeSend).toBe(true);
        // Lead fields must come from the Write node, not the gate's
        // resume-webhook payload ($json after a Wait node).
        const body = String(sendEnroll[0].parameters.jsonBody);
        expect(body).toContain("Write Email From Your Template");
        expect(body).not.toContain("$json.email");
      } else {
        // Approval queue: no send/enroll node at all.
        expect(sendEnroll).toHaveLength(0);
        expect(all.some((n) => n.id === "pp-queue-approval")).toBe(true);
      }
    }
  );

  it("agent skill for sequencer=none + sendMode=send describes gate before Resend", () => {
    const skill = buildAgentSkill({ ...BASE, sequencer: "none", sendMode: "send" });
    expect(skill.indexOf("Human Approval Gate")).toBeGreaterThan(-1);
    expect(skill.indexOf("Human Approval Gate")).toBeLessThan(
      skill.indexOf("Send via Resend")
    );
    expect(skill).toMatch(
      /Nothing sends via Resend before a human resumes the Human Approval Gate/
    );
    expect(skill).not.toMatch(/Live mode is on/);
  });

  it("generator routineInstructions match the gated workflow for sendMode=send", async () => {
    // Sequencer selected: gate -> enroll, no Resend claim.
    const withSeq = await generateProspectPalRoutine(
      { sendMode: "send" },
      { sequencer: "smartlead" }
    );
    expect(withSeq.routineInstructions).toMatch(
      /Pause at the Human Approval Gate.*Enroll into smartlead only after a human approves/
    );
    expect(withSeq.routineInstructions).not.toMatch(/Resend/);
    expect(nodeNames(withSeq.n8nWorkflowJson)).not.toContain("Send via Resend");

    // Latent caller: sequencer "none" + sendMode "send" = gate -> Resend.
    const noSeq = await generateProspectPalRoutine(
      { sendMode: "send" },
      { sequencer: "none" } as unknown as Partial<SectionToolSelection>
    );
    expect(noSeq.routineInstructions).toMatch(
      /Pause at the Human Approval Gate.*Send via Resend only after a human approves/
    );
    const names = nodeNames(noSeq.n8nWorkflowJson);
    expect(names.indexOf("Human Approval Gate")).toBe(
      names.indexOf("Send via Resend") - 1
    );

    // Draft policy on that path: send node ships disabled.
    const draft = await generateProspectPalRoutine(
      { sendMode: "send" },
      { sequencer: "none", approvalPolicy: "draft" } as unknown as Partial<SectionToolSelection>
    );
    expect(draft.routineInstructions).toMatch(/Never send or enroll/);
    expect(findNode(draft.n8nWorkflowJson, /Send via Resend/).disabled).toBe(true);
  });
});

describe("compiler honesty: Apollo + LLM provider", () => {
  it("Apollo data tool emits a people-search node with persona titles", () => {
    const wf = buildN8nWorkflow({ ...BASE, dataTool: "apollo", crm: "hubspot" });
    expectImportable(wf);
    const apollo = findNode(wf, /Apollo People Search/);
    expect(apollo.parameters.url).toBe("https://api.apollo.io/api/v1/mixed_people/search");
    expect(String(apollo.parameters.jsonBody)).toContain("person_titles");
    expect(String(apollo.parameters.jsonBody)).toContain("VP of Engineering");
    expect(apollo.credentials?.httpHeaderAuth.name).toMatch(/Apollo API key/);
    // Dedupe after Apollo must reference the normalized lead email, not Apollo's payload.
    const dedupe = findNode(wf, /HubSpot Dedupe/);
    expect(String(dedupe.parameters.jsonBody)).toContain("Normalize + Skip Sent");
  });

  it.each([
    ["anthropic", "https://api.anthropic.com/v1/messages", "claude-3-5-sonnet-latest", /Anthropic API key/],
    ["openai", "https://api.openai.com/v1/chat/completions", "gpt-4o-mini", /OpenAI API key/],
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions", "anthropic/claude-3.5-sonnet", /OpenRouter API key/],
  ] as const)("%s selection emits correct provider URL/model/credential", (llmProvider, url, model, credRe) => {
    const wf = buildN8nWorkflow({ ...BASE, llmProvider });
    expectImportable(wf);
    const research = findNode(wf, /Research \+ First Line/);
    expect(research.parameters.url).toBe(url);
    expect(String(research.parameters.jsonBody)).toContain(model);
    expect(research.credentials?.httpHeaderAuth.name).toMatch(credRe);
    const meta = wf.meta as { selections: { llmProvider: string; llmModel: string } };
    expect(meta.selections.llmProvider).toBe(llmProvider);
    expect(meta.selections.llmModel).toBe(model);
  });

  it("full selection stack stays importable and ordered", () => {
    const wf = buildN8nWorkflow({
      ...BASE,
      crm: "twenty",
      sequencer: "instantly",
      dataTool: "apollo",
      llmProvider: "anthropic",
    });
    expectImportable(wf);
    const names = nodeNames(wf);
    expect(names.indexOf("Apollo People Search")).toBeLessThan(names.indexOf("Twenty Dedupe Check"));
    expect(names.indexOf("Twenty Dedupe Check")).toBeLessThan(names.indexOf("Drop If Already in Twenty"));
    expect(names.indexOf("Human Approval Gate")).toBeLessThan(names.indexOf("Enroll in Instantly"));
  });
});

describe("template PAS copy", () => {
  it("uses entered pain/product/persona and never pluralizes the title", () => {
    const pas = buildTemplatePas({
      companyName: "CloudVortex",
      offer: BASE.offer,
      product: "CloudVortex",
      pain: BASE.pain,
      personas: "VP of Engineering, Head of Infrastructure",
      triggers: "Hiring DevOps engineers",
    });
    const all = `${pas.hook} ${pas.agitate} ${pas.solution}`;
    expect(all).toContain("cloud bills keep climbing while nobody owns Kubernetes cost");
    expect(all).toContain("CloudVortex");
    expect(all).toContain("VP of Engineering");
    expect(all).not.toMatch(/VP Engineerings|Most VP/);
  });

  it("generator without a key is labeled template mode and uses the pain", async () => {
    const r = await generateProspectPalRoutine(
      { pain: BASE.pain, product: "CloudVortex", personas: "VP of Engineering" },
      { crm: "hubspot", sequencer: "instantly", aiEngine: "openrouter" }
    );
    expect(r.generation.mode).toBe("template");
    expect(r.generation.label).toBe(TEMPLATE_MODE_LABEL);
    expect(r.pasCopy.emailBody.fullText).toContain(BASE.pain);
    expect(r.pasCopy.emailBody.fullText).toContain("VP of Engineering");
    expect(r.pasCopy.emailBody.fullText).not.toMatch(/Engineerings/);
    // Selections reached the compiled workflow too.
    const names = nodeNames(r.n8nWorkflowJson);
    expect(names).toContain("HubSpot Dedupe Check");
    expect(names).toContain("Enroll in Instantly");
    expect(JSON.stringify(r.n8nWorkflowJson)).toContain("openrouter.ai");
  });
});

describe("LLM BYOK generation", () => {
  it("calls the provider and guarantees pain/product/persona in output", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                subjectVariants: ["One", "Two", "Three"],
                hook: "Saw the hiring push.",
                agitate: "Costs creep up quietly.",
                solution: "We can benchmark it in two minutes.",
                followUp: "Floating this up.",
              }),
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const r = await generateProspectPalRoutine(
      { pain: BASE.pain, product: "CloudVortex", personas: "VP of Engineering" },
      { aiEngine: "anthropic" },
      {
        llm: {
          provider: "anthropic",
          apiKey: "test-key-not-real",
          keySource: "one_off",
          fetchImpl: fetchImpl as unknown as typeof fetch,
        },
      }
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("test-key-not-real");
    expect(String(init.body)).toContain(BASE.pain);
    expect(r.generation.mode).toBe("llm");
    expect(r.generation.provider).toBe("anthropic");
    // Model omitted the required terms; generator must still include them.
    expect(r.pasCopy.emailBody.fullText).toContain(BASE.pain);
    expect(r.pasCopy.emailBody.fullText).toContain("CloudVortex");
    expect(r.pasCopy.emailBody.fullText).toContain("VP of Engineering");
    // The key is never echoed into any output.
    expect(JSON.stringify(r)).not.toContain("test-key-not-real");
  });

  it("LLM failure falls back to labeled template copy with a reason", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 401 }));
    const r = await generateProspectPalRoutine(
      { pain: BASE.pain },
      { aiEngine: "openai" },
      {
        llm: {
          provider: "openai",
          apiKey: "bad-key",
          keySource: "vault",
          fetchImpl: fetchImpl as unknown as typeof fetch,
        },
      }
    );
    expect(r.generation.mode).toBe("template");
    expect(r.generation.label).toBe(TEMPLATE_MODE_LABEL);
    expect(r.generation.fallbackReason).toMatch(/401/);
    expect(r.pasCopy.emailBody.fullText).toContain(BASE.pain);
  });
});

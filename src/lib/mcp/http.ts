import { authenticate, safeEqual } from "./auth";
import { AGENT_SLUG, DEMO_NOTICE, schemas, type Providers } from "./steps";
import type { Store } from "./types";

type Ctx = {
  userId: string;
  store: Store;
  providers: Providers;
  /**
   * Session-authenticated dashboard demo mode: providers are the stub/demo
   * providers (every response demo:true, enroll sends nothing), so the
   * entitlement/license check does not apply. Real providers always require
   * an entitlement, whether authenticated by sg_live_ key or session.
   */
  demoMode?: boolean;
};

export const MCP_TOOL_DEFINITIONS = [
  {
    name: "identify_signals",
    step: "01",
    phase: "Phase 1: Identification & Targeting",
    title: "Step 01: Identify Signals & ICP",
    description:
      "Step 01 of the Prospect Outreach Workflow: define the ICP and the external/internal buying signals that start the workflow.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["icp"],
      properties: {
        icp: { type: "string", description: "Who your ideal customer is" },
        signalSources: {
          type: "array",
          items: { type: "string" },
          description: "External or internal systems that show a signal (e.g. funding, hiring, platform migrations)",
        },
        workflowOrigin: {
          type: "string",
          enum: ["static_icp", "search_or_prompt", "another_workflow"],
          default: "static_icp",
        },
        searchQueries: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "build_company_list",
    step: "02",
    phase: "Phase 1: Identification & Targeting",
    title: "Step 02: Target Companies",
    description:
      "Step 02: segment and isolate target accounts into a single structured list from a spreadsheet, CRM extraction, or dynamic webhook.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["source"],
      properties: {
        source: {
          type: "string",
          enum: ["spreadsheet", "crm", "webhook"],
          description: "Spreadsheet, CRM view or dynamic webhook",
        },
        companies: {
          type: "array",
          items: {
            type: "object",
            required: ["name"],
            properties: {
              name: { type: "string" },
              domain: { type: "string" },
              signals: { type: "array", items: { type: "string" } },
            },
          },
        },
        crmFilter: { type: "string" },
      },
    },
  },
  {
    name: "find_contacts",
    step: "03",
    phase: "Phase 2: Sourcing & Intelligence",
    title: "Step 03: Contact Information",
    description:
      "Step 03: locate key decision-makers via your connected enrichment provider (e.g. Apollo when connected) or pre-acquired lead lists. Without a connected provider this returns demo:true sample contacts; no MX/SMTP verification is run.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["method", "personas"],
      properties: {
        method: {
          type: "string",
          enum: ["search_syntax_mx", "enrichment_platform", "pre_acquired_list"],
        },
        personas: {
          type: "array",
          items: { type: "string" },
          description: "Target buyer titles, e.g. ['VP Sales', 'Head of Growth']",
        },
        enrichmentProvider: {
          type: "string",
          enum: ["clay", "zoominfo", "apollo", "other"],
        },
      },
    },
  },
  {
    name: "research_prospect",
    step: "04",
    phase: "Phase 2: Sourcing & Intelligence",
    title: "Step 04: Deep Research",
    description:
      "Step 04: build the 6-part intelligence brief. Uses your Anthropic key (BYOK) when configured; otherwise returns a demo:true sample brief, not researched facts.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["company", "prospect", "yourProducts", "valueProposition"],
      properties: {
        company: { type: "string" },
        domain: { type: "string" },
        prospect: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string" },
            title: { type: "string" },
            linkedinUrl: { type: "string" },
          },
        },
        yourProducts: { type: "string" },
        valueProposition: { type: "string" },
        knownSignals: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "write_email",
    step: "05",
    phase: "Phase 3: Messaging & Execution",
    title: "Step 05: Personalized Email Copy",
    description:
      "Step 05: write either Delivery Framework A (full_email) or Delivery Framework B (body_only CRM token). Uses your Anthropic key (BYOK) when configured; otherwise returns demo:true template copy.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["brief", "format"],
      properties: {
        brief: { type: "object" },
        format: { type: "string", enum: ["full_email", "body_only"] },
        tone: { type: "string" },
        firstName: { type: "string" },
        signature: { type: "string" },
      },
    },
  },
  {
    name: "enroll_outreach",
    step: "06",
    phase: "Phase 3: Messaging & Execution",
    title: "Step 06: Connect & Enroll",
    description:
      "Step 06: enroll via your connected mailbox/sequencer. Gated by human approval. With the demo provider nothing is sent: the result is status demo_not_sent with demo:true.",
    gatedByHumanApproval: true,
    inputSchema: {
      type: "object",
      required: ["route"],
      properties: {
        route: { type: "string", enum: ["mailbox_direct", "sequencer"] },
        sequencerId: { type: "string" },
        contacts: {
          type: "array",
          items: {
            type: "object",
            required: ["email", "body"],
            properties: {
              email: { type: "string" },
              firstName: { type: "string" },
              subject: { type: "string" },
              body: { type: "string" },
            },
          },
        },
        approvalId: {
          type: "string",
          description: "Pass the id of a human-approved request to send it",
        },
      },
    },
  },
  {
    name: "n8n_architect_and_deploy",
    step: "07",
    phase: "Phase 4: n8n Engineer & Workflow Architect",
    title: "n8n Architect & Deploy",
    description:
      "Compiles an n8n workflow spec/JSON (demo:true, spec only, not deployed). Deploy it to your own n8n instance with your own X-N8N-API-KEY.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      required: ["intent"],
      properties: {
        intent: { type: "string" },
        surface: {
          type: "string",
          enum: [
            "instance_mcp",
            "mcp_server_trigger",
            "mcp_client_tool",
            "standard_workflow",
          ],
          default: "mcp_server_trigger",
        },
        integrations: { type: "array", items: { type: "string" } },
        n8nInstanceUrl: { type: "string" },
        deployMode: {
          type: "string",
          enum: ["spec_and_json", "live_deploy"],
          default: "spec_and_json",
        },
      },
    },
  },
  {
    name: "n8n_inspect_executions",
    step: "08",
    phase: "Phase 4: n8n Execution Analyst",
    title: "n8n Execution Analyst (Read-Only Telemetry)",
    description:
      "n8n execution analyst. Currently returns demo:true sample telemetry, not data from your n8n instance; connect your instance for real execution data.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      properties: {
        question: { type: "string", default: "snapshot" },
        executionId: { type: "string" },
        workflowId: { type: "string" },
        n8nInstanceUrl: { type: "string" },
      },
    },
  },
  {
    name: "composio_connect_integration",
    step: "09",
    phase: "Phase 4: Composio & Stack Integrations",
    title: "Composio OAuth & Stack Credential Bridge",
    description:
      "Connects or inspects GTM stack integrations (Apollo, HubSpot, Salesforce, Twenty, Slack, Gmail, LinkedIn) via Composio OAuth, n8n named credentials, or MCP ENV bindings.",
    gatedByHumanApproval: false,
    inputSchema: {
      type: "object",
      properties: {
        appId: {
          type: "string",
          enum: [
            "apollo",
            "twenty",
            "hubspot",
            "salesforce",
            "slack",
            "gmail",
            "linkedin",
          ],
          default: "hubspot",
        },
        mode: {
          type: "string",
          enum: ["status", "initiate_oauth", "mcp_credential_spec"],
          default: "status",
        },
        userId: { type: "string" },
      },
    },
  },
] as const;

const textResult = (value: unknown, isError = false) => ({
  content: [
    {
      type: "text" as const,
      text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
    },
  ],
  ...(isError ? { isError: true } : {}),
});

export async function executeMcpToolCall(
  ctx: Ctx,
  toolName: string,
  rawArgs: unknown
) {
  const { userId, store, providers } = ctx;

  // License check on every real-provider tool call (demo mode is stub-only)
  if (!ctx.demoMode && !(await store.hasEntitlement(userId, AGENT_SLUG))) {
    await store.logUsage({ userId, toolName, ok: false });
    return textResult(
      `No active license for ${AGENT_SLUG}. Purchase or activate your entitlement first.`,
      true
    );
  }

  try {
    if (toolName === "identify_signals") {
      const args = schemas.identify_signals.parse(rawArgs);
      const out = await providers.identifySignals(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "build_company_list") {
      const args = schemas.build_company_list.parse(rawArgs);
      const out = await providers.buildCompanyList(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "find_contacts") {
      const args = schemas.find_contacts.parse(rawArgs);
      const out = await providers.findContacts(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "research_prospect") {
      const args = schemas.research_prospect.parse(rawArgs);
      const out = await providers.researchProspect(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "write_email") {
      const args = schemas.write_email.parse(rawArgs);
      const out = await providers.writeEmail(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "enroll_outreach") {
      const args = schemas.enroll_outreach.parse(rawArgs);

      if (!args.approvalId) {
        if (!args.contacts?.length) {
          await store.logUsage({ userId, toolName, ok: false });
          return textResult(
            "contacts is required when creating an approval request.",
            true
          );
        }
        if (args.route === "sequencer" && !args.sequencerId) {
          await store.logUsage({ userId, toolName, ok: false });
          return textResult(
            "sequencerId is required when route is sequencer.",
            true
          );
        }

        const payload = {
          route: args.route,
          sequencerId: args.sequencerId,
          contacts: args.contacts,
        };
        const approval = await store.createApproval({
          userId,
          agentSlug: AGENT_SLUG,
          toolName: "enroll_outreach",
          input: payload,
        });
        await store.logUsage({ userId, toolName, ok: true });
        return textResult({
          status: "pending_approval",
          approvalId: approval.id,
          contactsStaged: args.contacts.length,
          route: args.route,
          next: `Wait for a human to approve request ${approval.id}, then call enroll_outreach again with approvalId: "${approval.id}". Execution uses your connected sequencer/mailbox; the demo provider returns demo_not_sent and sends nothing.`,
        });
      }

      const approval = await store.getApproval(args.approvalId);
      if (!approval || approval.userId !== userId) {
        await store.logUsage({ userId, toolName, ok: false });
        return textResult("Approval not found.", true);
      }
      if (approval.status === "pending") {
        await store.logUsage({ userId, toolName, ok: true });
        return textResult({
          status: "pending_approval",
          approvalId: approval.id,
          next: "Still waiting for human approval.",
        });
      }
      if (approval.status === "rejected") {
        await store.logUsage({ userId, toolName, ok: false });
        return textResult("This outreach was rejected by the reviewer.", true);
      }
      if (!(await store.markApprovalExecuted(approval.id))) {
        await store.logUsage({ userId, toolName, ok: false });
        return textResult("This approval has already been used.", true);
      }

      // Run the exact payload that was approved, ignoring anything passed on the second call.
      const approvedInput = approval.input as {
        route: "mailbox_direct" | "sequencer";
        sequencerId?: string;
        contacts: Array<{
          email: string;
          firstName?: string;
          subject?: string;
          body: string;
        }>;
      };
      const result = await providers.enroll(approvedInput);
      await store.logUsage({ userId, toolName, ok: true });
      const isDemo =
        !!result &&
        typeof result === "object" &&
        (result as Record<string, unknown>).demo === true;
      if (isDemo) {
        return textResult({
          status: "demo_not_sent",
          demo: true,
          _demo_notice: DEMO_NOTICE,
          approvalId: approval.id,
          result,
        });
      }
      return textResult({
        status: "sent",
        approvalId: approval.id,
        result,
      });
    }

    if (toolName === "n8n_architect_and_deploy") {
      const args = schemas.n8n_architect_and_deploy.parse(rawArgs);
      const out = await providers.n8nArchitectAndDeploy(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "n8n_inspect_executions") {
      const args = schemas.n8n_inspect_executions.parse(rawArgs);
      const out = await providers.n8nInspectExecutions(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    if (toolName === "composio_connect_integration") {
      const args = schemas.composio_connect_integration.parse(rawArgs);
      const out = await providers.composioConnectIntegration(args);
      await store.logUsage({ userId, toolName, ok: true });
      return textResult(out);
    }

    await store.logUsage({ userId, toolName, ok: false });
    return textResult(`Unknown tool: ${toolName}`, true);
  } catch (err) {
    await store.logUsage({ userId, toolName, ok: false });
    return textResult(
      err instanceof Error ? err.message : "Tool execution failed",
      true
    );
  }
}

const json = (
  body: unknown,
  status: number,
  headers: Record<string, string> = {}
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/**
 * POST /api/mcp: Streamable HTTP JSON-RPC 2.0 MCP front door.
 * Stateless per request so it runs on Vercel Serverless and Cloudflare Workers.
 */
export async function handleMcp(
  req: Request,
  deps: {
    store: Store;
    providers: Providers;
    /**
     * Signed-in dashboard user id (session cookie), resolved by the route.
     * Used only when no valid sg_live_ bearer key is present: entitled
     * users get the real providers; everyone else gets demo-labeled stub
     * providers. There is no public/demo API key.
     */
    sessionUserId?: string | null;
    /** Stub/demo providers for session demo mode. Defaults to real providers only when entitled. */
    demoProviders?: Providers;
  }
): Promise<Response> {
  const auth = await authenticate(req, deps.store);
  let userId: string;
  let providers = deps.providers;
  let demoMode = false;
  if (auth.ok) {
    userId = auth.userId;
  } else if (deps.sessionUserId) {
    userId = deps.sessionUserId;
    if (!(await deps.store.hasEntitlement(userId, AGENT_SLUG))) {
      if (!deps.demoProviders) {
        return json(
          {
            error:
              "No active license for this account. Use your own sg_live_ API key or activate an entitlement.",
          },
          403
        );
      }
      providers = deps.demoProviders;
      demoMode = true;
    }
  } else {
    return json(
      {
        error:
          "Missing or invalid API key. Send your own sg_live_ key as a Bearer token, or sign in to the dashboard for demo mode.",
      },
      401,
      { "www-authenticate": 'Bearer realm="salesgency"' }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  } | null;

  if (!body || typeof body !== "object") {
    return json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      },
      400
    );
  }

  const id = body.id ?? 1;
  const method = body.method;

  if (method === "initialize") {
    return json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: {
            name: "salesgency-prospect-outreach",
            version: "1.0.0",
          },
        },
      },
      200
    );
  }

  if (method === "notifications/initialized" || method === "ping") {
    return json({ jsonrpc: "2.0", id, result: {} }, 200);
  }

  if (method === "tools/list") {
    return json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOL_DEFINITIONS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        },
      },
      200
    );
  }

  if (method === "tools/call") {
    const params = (body.params ?? {}) as {
      name?: string;
      arguments?: unknown;
    };
    if (!params.name) {
      return json(
        {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Missing tool name" },
        },
        400
      );
    }
    const result = await executeMcpToolCall(
      { userId, store: deps.store, providers, demoMode },
      params.name,
      params.arguments ?? {}
    );
    return json({ jsonrpc: "2.0", id, result }, 200);
  }

  return json(
    {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    },
    404
  );
}

/**
 * POST /api/approvals/:id with {"decision":"approved"|"rejected"}.
 * Called by the operator dashboard or Slack webhook, protected by APPROVAL_SECRET.
 */
export async function handleApproval(
  req: Request,
  id: string,
  deps: { store: Store; secret?: string }
): Promise<Response> {
  const secret = deps.secret ?? process.env.APPROVAL_SECRET;
  // Fail closed: with no (or a too-short) APPROVAL_SECRET configured there
  // is no fallback secret to guess — approvals cannot be decided at all
  // until an operator sets APPROVAL_SECRET on the server.
  if (!secret || secret.length < 16) {
    return json(
      {
        error:
          "Approval endpoint is not configured: set APPROVAL_SECRET (at least 16 characters) in the server environment, then retry.",
      },
      503
    );
  }
  const given = req.headers.get("x-approval-secret") ?? "";
  if (!safeEqual(given, secret)) {
    return json({ error: "Forbidden" }, 403);
  }

  const body = (await req.json().catch(() => null)) as {
    decision?: string;
  } | null;
  if (body?.decision !== "approved" && body?.decision !== "rejected") {
    return json({ error: 'decision must be "approved" or "rejected"' }, 400);
  }
  const row = await deps.store.decideApproval(id, body.decision);
  if (!row) {
    return json({ error: "Approval not found or already decided" }, 409);
  }
  return json({ id: row.id, status: row.status, decidedAt: row.decidedAt }, 200);
}


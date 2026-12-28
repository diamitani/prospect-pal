import { NextResponse } from "next/server";
import { handleMcp, MCP_TOOL_DEFINITIONS } from "@/lib/mcp/http";
import { demoProviders, providers, store } from "@/lib/mcp/runtime";
import { requireSessionUserId } from "@/lib/connections/route-helpers";
import { ROSTR_AGENTS, SIX_STEP_AUTOMATION_FLOW } from "@/lib/rostr/agents-registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/mcp: Streamable HTTP JSON-RPC 2.0 MCP Server
 * Compatible with Claude Code, Cursor, Antigravity, MCP Inspector, Cloudflare Workers, and the interactive workbench.
 */
export async function POST(req: Request) {
  // Dashboard session fallback (no public/demo key): a signed-in user
  // without an sg_live_ key runs demo-labeled stub providers, or the real
  // providers if their account holds an entitlement. Cookie auth is only
  // honored for same-origin requests (CSRF guard); bearer keys are
  // unaffected.
  let sessionUserId: string | null = null;
  if (!req.headers.get("authorization") && !req.headers.get("x-api-key")) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    let sameOrigin = true;
    if (origin && host) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
    }
    if (sameOrigin) sessionUserId = await requireSessionUserId();
  }
  return handleMcp(req, { store, providers, demoProviders, sessionUserId });
}

/**
 * GET /api/mcp: Discovery manifest for agent harnesses, App Store / Marketplace browsers, and documentation.
 */
export const GET = () =>
  NextResponse.json({
    name: "salesgency-prospect-outreach",
    version: "1.0.0",
    protocol: "Model Context Protocol (Streamable HTTP JSON-RPC 2.0)",
    endpoint: "/api/mcp",
    approvalsEndpoint: "/api/approvals/[id]",
    valueProposition: "1 ICP or buying signal to a 6-step outbound workflow you run on your own stack (your CRM, sequencer, and LLM keys).",
    auth: "Send your own sg_live_ API key in the Authorization Bearer header. No demo/public key is provided; signed-in dashboard users without a key get demo-labeled stub output via their session.",
    demoMode: "Tools without a connected real provider return demo:true with a _demo_notice; demo enroll sends nothing (status demo_not_sent). Research/email use your Anthropic key (BYOK) when configured.",
    tools: MCP_TOOL_DEFINITIONS,
    workflowSteps: SIX_STEP_AUTOMATION_FLOW,
    agents: ROSTR_AGENTS.map((a) => ({
      slug: a.slug,
      name: a.name,
      version: a.version,
      humanApprovalGate: a.humanApprovalGate,
      tools: a.tools.map((t) => t.name),
    })),
    harnessConfigs: {
      claudeCodeAndCursor: {
        mcpServers: {
          "salesgency-outbound": {
            url: "https://prospect.salesgency.com/api/mcp",
            headers: {
              Authorization: "Bearer <your-api-key>",
            },
          },
        },
      },
      cloudflareWorkerOAuth: {
        provider: "@cloudflare/workers-oauth-provider",
        upstreamMcpUrl: "https://prospect.salesgency.com/api/mcp",
        note: "Wraps Streamable HTTP MCP with OAuth 2.1 for web-based Claude/ChatGPT connectors.",
      },
    },
  });

export const DELETE = () => new Response("Method not allowed", { status: 405 });


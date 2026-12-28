/**
 * Agent registry — rendered on marketing pages and served by the MCP/
 * rostr APIs. Copy honesty: connect-your-instance only; tools without a
 * connected real provider return demo:true sample output, enrollment is
 * approval-gated, and the canvas is a preview of the generated n8n JSON.
 */
export interface RostrAgentTool {
  name: string;
  file: string;
  phase: string;
  description: string;
  gatedByHumanApproval: boolean;
  requiresApproval: boolean;
}

export interface RostrAgentSpec {
  name: string;
  slug: string;
  version: string;
  category: string;
  tagline: string;
  summary: string;
  description: string;
  skillFile: string;
  price: string;
  nodeCount: number;
  pricing: {
    oneTime: string;
    pro: string;
    agency: string;
  };
  humanApprovalGate: string | null;
  approvalGates: string[];
  requiredScopes: string[];
  files: string[];
  tools: RostrAgentTool[];
  directoryTree: string[];
  harnesses: string[];
  manifestJson: Record<string, unknown>;
}

export const ROSTR_AGENTS: RostrAgentSpec[] = [
  {
    name: "Prospect Automation Engine",
    slug: "prospect-automation-engine",
    version: "1.0.0",
    category: "Outbound GTM",
    tagline: "1 ICP or buying signal to a 6-step outbound workflow for your own stack, with human approval before enrollment.",
    summary:
      "Skill package plus MCP tools for ICP targeting, contact sourcing, research briefs, and PAS outreach drafts. Tools without a connected real provider return demo:true sample output; enrollment is approval-gated and demo enroll sends nothing.",
    description:
      "Skill package plus MCP tools (Full-Body or Modular CRM Token copy). Connect your own CRM, data provider, sequencer, and LLM keys to run it for real; unconnected tools return demo:true sample output and demo enroll sends nothing.",
    skillFile: "prospect-automation-engine-skill.md",
    price: "$19.99",
    nodeCount: 9,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: "enroll_in_sequencer",
    approvalGates: ["enroll_in_sequencer"],
    requiredScopes: [
      "ENV:HUBSPOT_API_KEY",
      "ENV:CLAY_API_KEY",
      "ENV:ANTHROPIC_API_KEY",
      "ENV:SMARTLEAD_API_KEY",
      "ENV:APPROVAL_SECRET",
    ],
    files: [
      "agent.json",
      "soul.md",
      "SKILL.md",
      "tools.json",
      "workflow.n8n.json",
      "prompt.md",
      "eval.json",
      "README.md",
    ],
    tools: [
      {
        name: "scrape_buying_signals",
        file: "tools/scrape_buying_signals.js",
        phase: "Step 01: Signals & ICP",
        description:
          "Defines the funding, GTM hiring, and tech-stack signals that start the workflow (demo:true sample output until a real signal provider is connected).",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "dedupe_crm_contact",
        file: "tools/dedupe_crm_contact.js",
        phase: "Step 02-03: Target & CRM dedupe check",
        description:
          "CRM dedupe-check step for the CRM you connect (generated workflows check your CRM before outreach; demo mode checks nothing and says so).",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "generate_pas_outreach",
        file: "tools/generate_pas_outreach.js",
        phase: "Step 04-05: Research & Copy",
        description:
          "Drafts Full-Body (Framework A) or Modular Body Token (Framework B) outreach with your LLM key (BYOK), or labeled template copy when no key is configured.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "enroll_in_sequencer",
        file: "tools/enroll_in_sequencer.js",
        phase: "Step 06: Outreach Execution",
        description:
          "Approval-gated enroll step for your sequencer account. Nothing enrolls before a human approves; demo enroll sends nothing (demo_not_sent).",
        gatedByHumanApproval: true,
        requiresApproval: true,
      },
    ],
    directoryTree: [
      "agents/prospect-automation-engine/",
      "  manifest.json",
      "  instructions.md",
      "  skills/prospect-automation-engine-skill.md",
      "  tools/scrape_buying_signals.js",
      "  tools/dedupe_crm_contact.js",
      "  tools/generate_pas_outreach.js",
      "  tools/enroll_in_sequencer.js  # Gated by human approval",
    ],
    harnesses: [
      "Claude Code",
      "Cursor",
      "Antigravity",
      "Vercel AI SDK",
      "Cloudflare Workers",
      "n8n",
    ],
    manifestJson: {
      name: "Prospect Automation Engine",
      slug: "prospect-automation-engine",
      version: "1.0.0",
      runtime: "rostr-v1",
      mcpEndpoint: "/api/mcp",
      skill: "skills/prospect-automation-engine-skill.md",
      tools: [
        "scrape_buying_signals",
        "dedupe_crm_contact",
        "generate_pas_outreach",
        "enroll_in_sequencer",
      ],
      humanApprovalGates: ["enroll_in_sequencer"],
      escalationPolicy: "human-in-the-loop",
    },
  },
  {
    name: "n8n Systems Engineer & MCP Architect",
    slug: "n8n-engineer",
    version: "1.2.0",
    category: "n8n Instance Control Plane",
    tagline:
      "Generate n8n workflow JSON and MCP specs to deploy to your own n8n instance.",
    summary:
      "Skill package for n8n instance MCP patterns (mcpTrigger, MCP Client Tool, Call n8n Workflow Tool). Generated specs are demo-labeled; deploying runs against the instance you connect in Settings → Connections.",
    description:
      "Skill package for n8n instance MCP patterns and sub-workflows. The deployable artifact is generated n8n JSON you push to your own connected instance; spec output alone deploys nothing.",
    skillFile: "n8n-engineer/SKILL.md",
    price: "$19.99",
    nodeCount: 7,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: "deploy_live_n8n_workflow",
    approvalGates: ["deploy_live_n8n_workflow"],
    requiredScopes: [
      "ENV:N8N_BASE_URL",
      "ENV:N8N_API_KEY",
      "ENV:COMPOSIO_API_KEY",
    ],
    files: [
      "SKILL.md",
      "references/architecture.md",
      "references/agents.md",
      "references/http-api.md",
      "assets/workflows/mcp-server-gtm-skeleton.json",
      "assets/workflows/gtm-outbound-personalization-gateway.json",
      "assets/workflows/gtm-account-research-copilot.json",
      "assets/workflows/gtm-deal-acceleration-orchestrator.json",
    ],
    tools: [
      {
        name: "n8n_architect_and_deploy",
        file: "tools/n8n_architect_and_deploy.js",
        phase: "n8n Control Plane",
        description:
          "Generates an n8n workflow spec/JSON (demo:true, spec only, not deployed). Push it to your connected instance from the dashboard to create it there, inactive.",
        gatedByHumanApproval: true,
        requiresApproval: true,
      },
      {
        name: "configure_mcp_server_trigger",
        file: "tools/configure_mcp_server_trigger.js",
        phase: "MCP Server Trigger",
        description:
          "Spec for wiring @n8n/n8n-nodes-langchain.mcpTrigger + toolWorkflow in your own instance so MCP clients can call workflows you choose to expose.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "composio_connect_integration",
        file: "tools/composio_connect_integration.js",
        phase: "Composio & Stack Auth",
        description:
          "Checks Composio connection status when COMPOSIO_API_KEY is configured; otherwise returns demo-labeled status. Credentials you connect live in the server-side vault or in n8n itself.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
    ],
    directoryTree: [
      "n8n-engineer/",
      "  SKILL.md",
      "  references/architecture.md",
      "  references/agents.md",
      "  references/http-api.md",
      "  references/gtm.md",
      "  assets/workflows/mcp-server-gtm-skeleton.json",
      "  assets/workflows/gtm-outbound-personalization-gateway.json",
    ],
    harnesses: [
      "Claude Code",
      "Cursor",
      "Antigravity",
      "n8n Instance MCP",
      "Vercel AI SDK",
    ],
    manifestJson: {
      name: "n8n Systems Engineer & MCP Architect",
      slug: "n8n-engineer",
      version: "1.2.0",
      runtime: "rostr-v1",
      mcpEndpoint: "/api/mcp",
      skill: "n8n-engineer/SKILL.md",
      tools: [
        "n8n_architect_and_deploy",
        "configure_mcp_server_trigger",
        "composio_connect_integration",
      ],
      humanApprovalGates: ["deploy_live_n8n_workflow"],
      escalationPolicy: "human-in-the-loop",
    },
  },
  {
    name: "n8n Execution Analyst",
    slug: "n8n-execution-analyst",
    version: "1.1.0",
    category: "n8n Execution Analyst (demo until connected)",
    tagline:
      "Execution-analyst skill package; telemetry is demo/sample until your n8n instance is connected.",
    summary:
      "Answers execution questions over sample data today (demo:true, clearly labeled). Connect your own n8n instance for real execution data; nothing here reads your instance until you do.",
    description:
      "Skill package for diagnosing n8n executions (stop-nodes, 401/429/504 classes, stalls). Current MCP output is demo/sample telemetry, not data from your instance, until you connect it.",
    skillFile: "n8n-execution-analyst/SKILL.md",
    price: "$19.99",
    nodeCount: 6,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: null,
    approvalGates: [],
    requiredScopes: [
      "ENV:N8N_BASE_URL",
      "ENV:N8N_API_KEY",
      "ENV:REPORT_RECIPIENT",
    ],
    files: [
      "SKILL.md",
      "docs/README.md",
      "docs/SCHEMA.md",
      "docs/RUNBOOK.md",
      "docs/n8n-workflow.json",
      "scripts/ingest.py",
      "scripts/diagnose.py",
      "scripts/query.py",
    ],
    tools: [
      {
        name: "n8n_inspect_executions",
        file: "scripts/query.py",
        phase: "Read-Only Telemetry",
        description:
          "Answers execution questions over demo/sample logs today (demo:true). Real answers require your connected n8n instance.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "diagnose_stop_node",
        file: "scripts/diagnose.py",
        phase: "Root Cause Analysis",
        description:
          "Classifies error signatures (rate_limit 429, auth 401, timeout 504, validation) in sample or connected execution data and suggests node-level fixes.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "detect_stalled_workflows",
        file: "scripts/diagnose.py",
        phase: "Stall Monitor (>26h)",
        description:
          "Stall-check pattern for scheduled workflows; demo output is labeled sample data, never presented as your telemetry.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
    ],
    directoryTree: [
      "n8n-execution-analyst/",
      "  SKILL.md",
      "  docs/README.md",
      "  docs/SCHEMA.md",
      "  docs/n8n-workflow.json",
      "  scripts/ingest.py",
      "  scripts/diagnose.py",
      "  scripts/query.py",
      "  dashboard/build.py",
    ],
    harnesses: [
      "Claude Code",
      "Cursor",
      "Antigravity",
      "n8n Native Workflow",
      "Vercel AI SDK",
    ],
    manifestJson: {
      name: "n8n Execution Analyst",
      slug: "n8n-execution-analyst",
      version: "1.1.0",
      runtime: "rostr-v1",
      mcpEndpoint: "/api/mcp",
      skill: "n8n-execution-analyst/SKILL.md",
      tools: [
        "n8n_inspect_executions",
        "diagnose_stop_node",
        "detect_stalled_workflows",
      ],
      humanApprovalGates: [],
      escalationPolicy: "read-only-safe",
    },
  },
  {
    name: "n8n Workflow Architect (FDE)",
    slug: "n8n-workflow-architect",
    version: "1.0.0",
    category: "PAL x ROSTR Compiler",
    tagline:
      "Turns GTM intent into an n8n spec and generated JSON for your own instance.",
    summary:
      "Runs PAL intake and ROSTR classification to produce a spec, diagram, node config table, and importable n8n JSON. Review it before deploying to your instance.",
    description:
      "Takes an automation description or SOP and compiles a specification (overview, node breakdown, config chart, diagram) plus importable n8n JSON for your own instance.",
    skillFile: "n8n-workflow-architect/SKILL.md",
    price: "$19.99",
    nodeCount: 9,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: null,
    approvalGates: [],
    requiredScopes: [
      "ENV:HUBSPOT_API_KEY",
      "ENV:CLAY_API_KEY",
      "ENV:AMPLEMARKET_API_KEY",
      "ENV:SLACK_BOT_TOKEN",
    ],
    files: [
      "n8n-workflow-architect/SKILL.md",
      "agent.json",
      "workflow.n8n.json",
      "README.md",
    ],
    tools: [
      {
        name: "pal_intake_compiler",
        file: "tools/pal_intake_compiler.js",
        phase: "Phase 1: PAL Intake",
        description:
          "Extracts intent, trigger_type, integrations, data_in, data_out, and ambiguity_score (0.0-1.0).",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "rostr_npao_classifier",
        file: "tools/rostr_npao_classifier.js",
        phase: "Phase 2: ROSTR NPAO",
        description:
          "Classifies workflow requirements into Necessity (Auth/Schema), Anxiety (Rate limits/Errors), Priority (Core logic), and Opportunity (Alerts).",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "compile_six_outputs",
        file: "tools/compile_six_outputs.js",
        phase: "Phase 3: 6-Output Spec",
        description:
          "Produces Overview, Step Breakdown, Node Config Chart, Mermaid Diagram, Error/Batching Architecture, and ELT Summary.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
    ],
    directoryTree: [
      "n8n-workflow-architect/",
      "  SKILL.md",
      "  agent.json",
      "  workflow.n8n.json",
      "  README.md",
    ],
    harnesses: ["Claude Code", "Cursor", "Antigravity", "Vercel AI SDK", "n8n"],
    manifestJson: {
      name: "n8n Workflow Architect (FDE)",
      slug: "n8n-workflow-architect",
      version: "1.0.0",
      runtime: "rostr-v1",
      mcpEndpoint: "/api/mcp",
      skill: "n8n-workflow-architect/SKILL.md",
      tools: [
        "pal_intake_compiler",
        "rostr_npao_classifier",
        "compile_six_outputs",
      ],
      humanApprovalGates: [],
      escalationPolicy: "spec-only-safe",
    },
  },
  {
    name: "Inbound Responder",
    slug: "inbound-responder",
    version: "1.0.0",
    category: "Inbound Speed-to-Lead",
    tagline:
      "Webhook workflow template for inbound leads: parse, score, and route in your own stack (no SLA; demo until connected).",
    summary:
      "Template for handling inbound form and website-intent webhooks you connect, scoring ICP fit and routing lead cards to your Slack. Unconnected output is demo/sample.",
    description:
      "Template for inbound form and website-intent webhooks you connect; scoring and Slack routing run in your stack once configured, demo/sample until then.",
    skillFile: "inbound-automation-engine-skill.md",
    price: "$19.99",
    nodeCount: 5,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: null,
    approvalGates: [],
    requiredScopes: [
      "ENV:HUBSPOT_API_KEY",
      "ENV:CLAY_API_KEY",
      "ENV:SLACK_BOT_TOKEN",
    ],
    files: [
      "agent.json",
      "soul.md",
      "SKILL.md",
      "tools.json",
      "workflow.n8n.json",
      "README.md",
    ],
    tools: [
      {
        name: "parse_inbound_lead",
        file: "tools/parse_inbound_lead.js",
        phase: "Step 01: Webhook Ingest",
        description:
          "Normalizes webhook payloads, resolves company domain, and extracts role metadata.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "score_icp_fit",
        file: "tools/score_icp_fit.js",
        phase: "Step 02: ICP Scoring",
        description:
          "Evaluates employee count, funding stage, and stack fit on a 0-100 rubric.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "route_to_slack",
        file: "tools/route_to_slack.js",
        phase: "Step 03: Instant Alert",
        description:
          "Routes a lead brief to your Slack workspace once you connect it (demo/sample until then).",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
    ],
    directoryTree: [
      "agents/inbound-responder/",
      "  manifest.json",
      "  instructions.md",
      "  skills/inbound-automation-engine-skill.md",
      "  tools/parse_inbound_lead.js",
      "  tools/score_icp_fit.js",
      "  tools/route_to_slack.js",
    ],
    harnesses: ["Claude Code", "Cursor", "Antigravity", "Vercel AI SDK", "n8n"],
    manifestJson: {
      name: "Inbound Responder",
      slug: "inbound-responder",
      version: "1.0.0",
      runtime: "rostr-v1",
      skill: "skills/inbound-automation-engine-skill.md",
      tools: ["parse_inbound_lead", "score_icp_fit", "route_to_slack"],
      humanApprovalGates: [],
      escalationPolicy: "auto-proceed",
    },
  },
  {
    name: "CRM Hygiene & Deal Risk",
    slug: "crm-hygiene",
    version: "1.0.0",
    category: "RevOps Infrastructure",
    tagline:
      "CRM hygiene workflow template: duplicate checks and human-gated merges against your connected CRM.",
    summary:
      "Template for auditing your connected CRM for stalled deals and duplicate records, with human-gated merges. Demo output is labeled and checks no real CRM.",
    description:
      "Template for auditing your connected CRM for stalled deals and duplicate records, with human-gated merges. Demo output is labeled and checks no real CRM.",
    skillFile: "crm-hygiene-scorer.md",
    price: "$19.99",
    nodeCount: 6,
    pricing: {
      oneTime: "$19.99",
      pro: "$49/mo",
      agency: "$249/mo",
    },
    humanApprovalGate: "dedupe_crm_records",
    approvalGates: ["dedupe_crm_records"],
    requiredScopes: [
      "ENV:HUBSPOT_API_KEY",
      "ENV:SALESFORCE_TOKEN",
      "ENV:APPROVAL_SECRET",
    ],
    files: [
      "agent.json",
      "soul.md",
      "SKILL.md",
      "tools.json",
      "workflow.n8n.json",
      "README.md",
    ],
    tools: [
      {
        name: "scan_deal_risk",
        file: "tools/scan_deal_risk.js",
        phase: "Step 01: Pipeline Audit",
        description:
          "Identifies open opportunities with missing next steps or stalled buyer activity.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
      {
        name: "dedupe_crm_records",
        file: "tools/dedupe_crm_records.js",
        phase: "Step 02: Gated Merge",
        description:
          "Stages duplicate merges for human approval in the CRM you connect; nothing merges without approval.",
        gatedByHumanApproval: true,
        requiresApproval: true,
      },
      {
        name: "generate_hygiene_scorecard",
        file: "tools/generate_hygiene_scorecard.js",
        phase: "Step 03: RevOps Digest",
        description:
          "Compiles pipeline cleanliness metrics and missing attribute coverage.",
        gatedByHumanApproval: false,
        requiresApproval: false,
      },
    ],
    directoryTree: [
      "agents/crm-hygiene/",
      "  manifest.json",
      "  instructions.md",
      "  skills/crm-hygiene-scorer.md",
      "  tools/scan_deal_risk.js",
      "  tools/dedupe_crm_records.js  # Gated by human approval",
      "  tools/generate_hygiene_scorecard.js",
    ],
    harnesses: ["Claude Code", "Cursor", "Antigravity", "Vercel AI SDK", "n8n"],
    manifestJson: {
      name: "CRM Hygiene & Deal Risk",
      slug: "crm-hygiene",
      version: "1.0.0",
      runtime: "rostr-v1",
      skill: "skills/crm-hygiene-scorer.md",
      tools: [
        "scan_deal_risk",
        "dedupe_crm_records",
        "generate_hygiene_scorecard",
      ],
      humanApprovalGates: ["dedupe_crm_records"],
      escalationPolicy: "human-in-the-loop",
    },
  },
];

export const SIX_STEP_AUTOMATION_FLOW = [
  {
    step: "01",
    phase: "Phase 1: Identification & Targeting",
    title: "Signals & ICP",
    subtitle: "Trigger Sources, Workflow Origins & Search Frameworks",
    mcpTool: "identify_signals",
    summary:
      "Define the precise triggers and characteristics that indicate a prospect is ready for outreach. Establish internal or external workflow origins.",
    description:
      "Define the precise triggers and characteristics that indicate a prospect is ready for outreach. Establish internal or external workflow origins.",
    bullets: [
      "Trigger Sources: Funding rounds, GTM hiring, platform migrations",
      "Workflow Origins: Secondary automation workflows or direct signal hooks",
      "Search Parameters: Active web search queries or AI prompt frameworks",
      "Static ICP: Well-defined Ideal Customer Profile firmographics",
    ],
    highlights: [
      "Trigger Sources: Funding rounds, GTM hiring, platform migrations",
      "Workflow Origins: Secondary automation workflows or direct signal hooks",
      "Search Parameters: Active web search queries or AI prompt frameworks",
      "Static ICP: Well-defined Ideal Customer Profile firmographics",
    ],
  },
  {
    step: "02",
    phase: "Phase 1: Identification & Targeting",
    title: "Targeting",
    subtitle: "Spreadsheets, CRM Extraction & Dynamic Intent Webhooks",
    mcpTool: "build_company_list",
    summary:
      "Segment and isolate your target accounts into structured operational lists regardless of data source (CSV, CRM, Webhooks).",
    description:
      "Segment and isolate your target accounts into structured operational lists regardless of data source (CSV, CRM, Webhooks).",
    bullets: [
      "Spreadsheet Repositories: Standardized CSV or Google Sheets databases",
      "CRM Extraction: Filtered account views pulled from HubSpot or Salesforce",
      "Dynamic Webhooks: website-intent webhooks from tools you connect (e.g. RB2B, Factors.ai)",
    ],
    highlights: [
      "Spreadsheet Repositories: Standardized CSV or Google Sheets databases",
      "CRM Extraction: Filtered account views pulled from HubSpot or Salesforce",
      "Dynamic Webhooks: website-intent webhooks from tools you connect (e.g. RB2B, Factors.ai)",
    ],
  },
  {
    step: "03",
    phase: "Phase 2: Sourcing & Intelligence",
    title: "Contact Sourcing",
    subtitle: "Apollo when you select it, public search, or pre-acquired lead lists",
    mcpTool: "find_contacts",
    summary:
      "Identify decision-makers with the Apollo node when you select Apollo (your key), web search, or a pre-acquired list. Without a connected provider, output is demo:true sample data.",
    description:
      "Identify decision-makers with the Apollo node when you select Apollo (your key), web search, or a pre-acquired list. Without a connected provider, output is demo:true sample data.",
    bullets: [
      "Public Search & Syntax Matching: name/domain patterns (no MX/SMTP verification is run in demo mode)",
      "Apollo contact node when you select Apollo (your Apollo key); other providers only when you connect them",
      "Pre-Acquired Lead Databases: Bypass Steps 1 and 2 directly to research",
    ],
    highlights: [
      "Public Search & Syntax Matching: name/domain patterns (no MX/SMTP verification is run in demo mode)",
      "Apollo contact node when you select Apollo (your Apollo key); other providers only when you connect them",
      "Pre-Acquired Lead Databases: Bypass Steps 1 and 2 directly to research",
    ],
  },
  {
    step: "04",
    phase: "Phase 2: Sourcing & Intelligence",
    title: "Deep Research",
    subtitle: "Induced Facts + Deduced Bottlenecks + Value Prop",
    mcpTool: "research_prospect",
    summary:
      "Gather contextual account and lead intelligence. Uncover induced and deduced signals, and map them to your value proposition.",
    description:
      "Gather contextual account and lead intelligence. Uncover induced and deduced signals, and map them to your value proposition.",
    bullets: [
      "Company & Prospect Overview: Core business model, growth, and prospect role",
      "Induced Signals: Explicit events like job postings, funding, or migrations",
      "Deduced Signals: Implicit challenges implied by company size, stack, or shifts",
      "Value Proposition: Precise ROI narrative tailored to their current scenario",
    ],
    highlights: [
      "Company & Prospect Overview: Core business model, growth, and prospect role",
      "Induced Signals: Explicit events like job postings, funding, or migrations",
      "Deduced Signals: Implicit challenges implied by company size, stack, or shifts",
      "Value Proposition: Precise ROI narrative tailored to their current scenario",
    ],
  },
  {
    step: "05",
    phase: "Phase 3: Messaging & Execution",
    title: "Personalization",
    subtitle: "Delivery Framework A (Full-Body) & Framework B (CRM Token)",
    mcpTool: "write_email",
    summary:
      "Draft messaging from the research brief with your LLM key (BYOK), or labeled template copy when no key is configured.",
    description:
      "Draft messaging from the research brief with your LLM key (BYOK), or labeled template copy when no key is configured.",
    bullets: [
      "Delivery Framework A (Full-Body): Greeting, context, value prop, CTA, and sign-off",
      "Delivery Framework B (Modular Body Only): Core body mapped as a CRM token (Hi [Name], {{email_body_token}}, Best, [Sig])",
    ],
    highlights: [
      "Delivery Framework A (Full-Body): Greeting, context, value prop, CTA, and sign-off",
      "Delivery Framework B (Modular Body Only): Core body mapped as a CRM token (Hi [Name], {{email_body_token}}, Best, [Sig])",
    ],
  },
  {
    step: "06",
    phase: "Phase 3: Messaging & Execution",
    title: "Outreach Execution",
    subtitle: "Approval-gated sequencer enroll node (your sequencer account)",
    mcpTool: "enroll_outreach",
    summary:
      "Enroll approved contacts through the approval-gated enroll node in your generated workflow, using your sequencer account. Demo enroll sends nothing.",
    description:
      "Enroll approved contacts through the approval-gated enroll node in your generated workflow, using your sequencer account. Demo enroll sends nothing.",
    bullets: [
      "Approval Gate: execution pauses for human review before any enroll/send node",
      "Sequencer Enroll Node: enrolls into your sequencer account only after approval",
      "Human-in-the-Loop Gate: Never sends on first call; requires verified approvalId",
    ],
    highlights: [
      "Approval Gate: execution pauses for human review before any enroll/send node",
      "Sequencer Enroll Node: enrolls into your sequencer account only after approval",
      "Human-in-the-Loop Gate: Never sends on first call; requires verified approvalId",
    ],
  },
] as const;

export const ARCHITECTURE_BLUEPRINT_NODES = [
  {
    id: "01",
    node: "01 Intake & Cron",
    title: "Intake & Cron",
    caption:
      "Trigger node in the generated JSON; it runs on your schedule in your own n8n instance.",
    function:
      "Trigger node in the generated JSON; it runs on your schedule in your own n8n instance.",
    platforms: "n8n, Make.com, Webhooks",
    binding: "n8n-nodes-base.scheduleTrigger",
    stage: "trigger" as const,
    icon: "Zap" as const,
  },
  {
    id: "02",
    node: "02 Data Normalizer",
    title: "Data Normalizer",
    caption:
      "Cleans messy lead entries, normalizes domains, and standardizes payload schemas.",
    function:
      "Cleans messy lead entries, normalizes domains, and standardizes payload schemas.",
    platforms: "JavaScript / Code Nodes",
    binding: "n8n-nodes-base.code",
    stage: "logic" as const,
    icon: "FileCode" as const,
  },
  {
    id: "03",
    node: "03 CRM Dedupe Check",
    title: "CRM Dedupe Check",
    caption:
      "Dedupe-check node for the CRM you select: searches your CRM (your credentials in n8n) and drops leads that already exist there.",
    function:
      "Dedupe-check node for the CRM you select: searches your CRM (your credentials in n8n) and drops leads that already exist there.",
    platforms: "Your selected CRM (HubSpot, Twenty, Salesforce, Pipedrive, or Attio)",
    binding: "n8n-nodes-base.hubspot",
    stage: "shield" as const,
    icon: "ShieldCheck" as const,
  },
  {
    id: "04",
    node: "04 Data Tool Adapter",
    title: "Data Tool Adapter",
    caption:
      "Apollo people-search node when you select Apollo (your Apollo key); omitted when you do not.",
    function:
      "Apollo people-search node when you select Apollo (your Apollo key); omitted when you do not.",
    platforms: "Apollo (when selected)",
    binding: "n8n-nodes-base.httpRequest",
    stage: "data" as const,
    icon: "Search" as const,
  },
  {
    id: "05",
    node: "05 AI Research & Copy",
    title: "AI Research & Copy",
    caption:
      "Drafts PAS outreach with your LLM key (BYOK) or labeled template copy when no key is configured.",
    function:
      "Drafts PAS outreach with your LLM key (BYOK) or labeled template copy when no key is configured.",
    platforms: "Your LLM key (BYOK) or template mode",
    binding: "@n8n/n8n-nodes-langchain.agent",
    stage: "ai" as const,
    icon: "Sparkles" as const,
  },
  {
    id: "06",
    node: "06 Approval Switch",
    title: "Approval Switch",
    caption:
      "Pauses execution for human review; nothing enrolls or sends until a human approves.",
    function:
      "Pauses execution for human review; nothing enrolls or sends until a human approves.",
    platforms: "n8n Wait node + approval webhook",
    binding: "n8n-nodes-base.switch",
    stage: "logic" as const,
    icon: "Scale" as const,
  },
  {
    id: "07",
    node: "07 CRM & Sequencer",
    title: "CRM & Sequencer",
    caption:
      "Approval-gated enroll node for your sequencer account, after the CRM dedupe check and human approval.",
    function:
      "Approval-gated enroll node for your sequencer account, after the CRM dedupe check and human approval.",
    platforms: "Your sequencer account",
    binding: "n8n-nodes-base.smartlead",
    stage: "sequence" as const,
    icon: "Send" as const,
  },
] as const;

export const ROSTR_RUNTIME_MODULES = [
  {
    module: "api/rostr/validator.js",
    path: "api/rostr/validator.js",
    purpose:
      "Validates the manifest version, required strings, tool list, and escalation policies.",
    responsibility:
      "Validates the manifest version, required strings, tool list, and escalation policies.",
  },
  {
    module: "api/rostr/registry.js",
    path: "api/rostr/registry.js",
    purpose:
      "Dynamically discovers and loads agent definitions, skill files, and tool schemas.",
    responsibility:
      "Dynamically discovers and loads agent definitions, skill files, and tool schemas.",
  },
  {
    module: "api/rostr/entitlements.js",
    path: "api/rostr/entitlements.js",
    purpose:
      "Enforces access control based on user purchases, subscriptions, or master bundle licenses.",
    responsibility:
      "Enforces access control based on user purchases, subscriptions, or master bundle licenses.",
  },
  {
    module: "api/rostr/runtime.js",
    path: "api/rostr/runtime.js",
    purpose:
      "Orchestrates dynamic skill injection, PAL prompt compilation, and human-in-the-loop approval blocks.",
    responsibility:
      "Orchestrates dynamic skill injection, PAL prompt compilation, and human-in-the-loop approval blocks.",
  },
  {
    module: "scripts/package-rostr-agents.js",
    path: "scripts/package-rostr-agents.js",
    purpose:
      "Deterministically compiles each agent folder into a standalone .zip archive with README.md, LICENSE.txt, and data/rostr-manifest-ledger.json.",
    responsibility:
      "Deterministically compiles each agent folder into a standalone .zip archive with README.md, LICENSE.txt, and data/rostr-manifest-ledger.json.",
  },
] as const;

export const C4_SYSTEM_CONTEXT_LINKS = [
  {
    link: "Operator to SalesGency Platform",
    protocol: "HTTPS",
    flows: "Purchases agents, configures active skills, signs off on staged leads",
  },
  {
    link: "Platform to Customer n8n Instance",
    protocol: "REST API (X-N8N-API-KEY) & MCP Trigger",
    flows:
      "Pushes generated workflow JSON to your connected instance (created inactive); execution telemetry is demo/sample until connected",
  },
  {
    link: "Platform to Composio OAuth Hub",
    protocol: "Composio REST (when COMPOSIO_API_KEY is configured)",
    flows:
      "Connection-status checks for tools you connect via Composio; demo-labeled when unconfigured",
  },
  {
    link: "Platform to LLM Inference Providers",
    protocol: "Vercel AI SDK / Streaming",
    flows: "Sends compiled PAL prompts, receives tool calls and PAS copy",
  },
  {
    link: "Platform to Outreach Sequencer",
    protocol: "REST API",
    flows: "Approval-gated enroll node enrolls approved prospects into your sequencer account",
  },
  {
    link: "Platform to Slack Workspace",
    protocol: "Webhooks",
    flows: "Optional Slack alert node in generated workflows, using your Slack webhook",
  },
] as const;

import { buildN8nWorkflow, buildAgentSkill, DEFAULT_EMAIL_TEMPLATE, DEFAULT_SIGNAL_SOURCE, type CompilerIntake } from "./n8n-compiler";

/**
 * Backend Prospect PAL Generator
 * 
 * Takes user intake (ICP, offer, personas, buying signals), uploaded documents (playbooks,
 * messaging guides, transcripts), and section-by-section tool selection, then compiles:
 * 1. Customized ICP & Campaign Strategy Dossier
 * 2. 3-Sentence Problem-Agitate-Solution (PAS) Email Sequence
 * 3. Production 9-Node n8n Workflow JSON
 * 4. Autonomous Agent Routine / SKILL.md package
 */

export interface GeneratorIntake {
  companyName: string;
  website?: string;
  offer: string;
  icp: string;
  personas: string;
  triggers: string;
  pastedBrief?: string;
  signalSource?: string;
  emailTemplate?: string;
  sendMode?: "approval" | "send";
  approvalWebhookUrl?: string;
  senderName?: string;
  senderEmail?: string;
  connections?: Record<string, boolean>;
  docs?: {
    name: string;
    content: string;
    type?: string;
  }[];
}

export interface SectionToolSelection {
  trigger: "cron" | "webhook" | "csv" | "apollo_search";
  crm: "twenty" | "hubspot" | "salesforce" | "pipedrive" | "attio";
  dataTool: "apollo" | "clay" | "prospeo" | "dropcontact" | "zoominfo";
  aiEngine: "claude" | "gpt4" | "gemini" | "bedrock";
  sequencer: "smartlead" | "instantly" | "hubspot_seq" | "lemlist";
  alertChannel: "slack" | "discord" | "email" | "auto";
  /**
   * "auto" is accepted for backwards compatibility but is ALWAYS coerced to
   * human approval — generated routines are draft-only (see enforceDraftOnly).
   */
  approvalPolicy: "auto" | "approval" | "draft";
}

export type EnforcedApprovalPolicy = "approval" | "draft";

export const ROUTINE_GUARDRAILS = {
  draftOnly: true,
  humanApprovalRequired: true,
  autoSend: false,
  autoEnroll: false,
} as const;

/**
 * Guardrail: generated routines never auto-send or auto-enroll. Any "auto"
 * (or unknown) policy becomes human approval; "draft" stays draft-only.
 */
export function enforceDraftOnlyPolicy(policy: unknown): EnforcedApprovalPolicy {
  return policy === "draft" ? "draft" : "approval";
}

export interface GeneratedRoutineResult {
  campaignId: string;
  createdAt: string;
  strategyDossier: {
    summary: string;
    icpTarget: string;
    decisionMakers: string[];
    buyingTriggers: string[];
    messagingAngles: string[];
    shieldRules: string[];
  };
  pasCopy: {
    subjectVariants: string[];
    emailBody: {
      hook: string;
      agitate: string;
      solution: string;
      fullText: string;
    };
    followUp: {
      day: number;
      body: string;
    };
  };
  n8nWorkflowJson: Record<string, unknown>;
  agentSkillMd: string;
  routineInstructions: string;
}

// ── Default Fallback Presets ──
export const DEFAULT_TOOL_SELECTION: SectionToolSelection = {
  trigger: "cron",
  crm: "twenty",
  dataTool: "apollo",
  aiEngine: "claude",
  sequencer: "smartlead",
  alertChannel: "slack",
  approvalPolicy: "approval",
};

export const DEFAULT_INTAKE: GeneratorIntake = {
  companyName: "Acme Cloud",
  offer: "Automated Kubernetes cost optimization reducing AWS bills by 35%",
  icp: "Series A-C B2B SaaS companies with 50-500 employees running AWS EKS",
  personas: "VP of Engineering, Head of Infrastructure, DevOps Lead",
  triggers: "Expanding multi-region Kubernetes clusters, hiring DevOps engineers",
};

/**
 * Generate complete Prospect PAL package
 */
export async function generateProspectPalRoutine(
  intake: Partial<GeneratorIntake>,
  tools: Partial<SectionToolSelection>
): Promise<GeneratedRoutineResult> {
  const mergedIntake: GeneratorIntake = {
    ...DEFAULT_INTAKE,
    ...intake,
  };

  const requestedPolicy = tools.approvalPolicy ?? DEFAULT_TOOL_SELECTION.approvalPolicy;
  const mergedTools: Omit<SectionToolSelection, "approvalPolicy"> & {
    approvalPolicy: EnforcedApprovalPolicy;
  } = {
    ...DEFAULT_TOOL_SELECTION,
    ...tools,
    approvalPolicy: enforceDraftOnlyPolicy(requestedPolicy),
  };
  const policyOverridden = requestedPolicy === "auto";

  const campaignId = `pal_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  const now = new Date().toISOString();

  // Combine uploaded docs context if present
  let docContext = "";
  if (mergedIntake.docs && mergedIntake.docs.length > 0) {
    docContext = mergedIntake.docs
      .map((d) => `--- DOCUMENT: ${d.name} ---\n${d.content.slice(0, 3000)}`)
      .join("\n\n");
  }

  // Synthesize PAS Copy
  const company = mergedIntake.companyName;
  const offer = mergedIntake.offer;
  const primaryPersona = mergedIntake.personas.split(",")[0].trim() || "Engineering Leader";
  const primaryTrigger = mergedIntake.triggers.split(",")[0].trim() || "Scaling infrastructure";

  const hook = `Saw ${company} is prioritizing ${primaryTrigger.toLowerCase()} this quarter.`;
  const agitate = `Most ${primaryPersona}s we work with still lose hours every week to manual list building, verification and follow-ups.`;
  const solution = `We built ${offer.toLowerCase()} so your team can move faster with zero manual overhead. Open to a 2-minute benchmark?`;

  const fullText = `Hi {{first_name}},\n\n${hook} ${agitate} ${solution}\n\nBest,\n{{sender_name}}`;

  const compilerIntake: CompilerIntake = {
    companyName: company,
    offer,
    icp: mergedIntake.icp,
    personas: mergedIntake.personas,
    triggers: mergedIntake.triggers,
    signalSource: mergedIntake.signalSource || DEFAULT_SIGNAL_SOURCE,
    emailTemplate: mergedIntake.emailTemplate || DEFAULT_EMAIL_TEMPLATE,
    sendMode: mergedIntake.sendMode === "send" ? "send" : "approval",
    approvalWebhookUrl: mergedIntake.approvalWebhookUrl,
    senderName: mergedIntake.senderName,
    senderEmail: mergedIntake.senderEmail,
    connections: mergedIntake.connections,
  };
  const n8nWorkflowJson = buildN8nWorkflow(compilerIntake) as Record<string, unknown> & {
    meta: Record<string, unknown>;
    active: boolean;
  };
  // Draft-only guardrail is authoritative in the exported workflow meta.
  n8nWorkflowJson.active = false;
  n8nWorkflowJson.meta = {
    ...n8nWorkflowJson.meta,
    guardrails: ROUTINE_GUARDRAILS,
    approvalPolicy: mergedTools.approvalPolicy,
  };

  const agentSkillMd =
    buildAgentSkill(compilerIntake) +
    (policyOverridden
      ? "\n\n> Guardrail: requested auto was overridden to human approval. Nothing sends or enrolls without a human approving first.\n"
      : "");

  const routineInstructions = `Prospect PAL Routine for ${company}:
1. Run Node 01 daily at 09:00 AM to fetch new candidates matching ICP: "${mergedIntake.icp}".
2. Check ${mergedTools.crm} for deal collisions. Drop matches immediately.
3. Run waterfall reveal via ${mergedTools.dataTool}. Validate SMTP handshake.
4. Synthesize PAS email using ${mergedTools.aiEngine}.
5. ${mergedTools.approvalPolicy === "draft" ? "Queue as draft only in Prospect Pal. Never send or enroll." : "Queue draft in Prospect Pal and notify " + mergedTools.alertChannel + " for human approval. Enroll into " + mergedTools.sequencer + " only after a human approves."}
6. Monitor run telemetry; alert if error rate exceeds 1%.`;

  return {
    campaignId,
    createdAt: now,
    strategyDossier: {
      summary: `Autonomous GTM engine targeting ${mergedIntake.personas} at ${mergedIntake.icp}.`,
      icpTarget: mergedIntake.icp,
      decisionMakers: mergedIntake.personas.split(",").map((p) => p.trim()),
      buyingTriggers: mergedIntake.triggers.split(",").map((t) => t.trim()),
      messagingAngles: [
        `Operational efficiency and cost reduction via ${offer}`,
        `Eliminating manual drudgery for ${primaryPersona}`,
        `Addressing ${primaryTrigger} before it bottlenecks growth`,
      ],
      shieldRules: [
        `Exclude accounts with active deals in ${mergedTools.crm}`,
        `Exclude contacts contacted within past 90 days`,
        `Drop invalid MX or non-deliverable SMTP responses`,
      ],
    },
    pasCopy: {
      subjectVariants: [
        `Quick question re: ${primaryPersona} at {{company}}`,
        `${company} & {{company}} · ${primaryTrigger.toLowerCase()}`,
        `Question about {{company}}'s ${primaryTrigger.split(" ")[0].toLowerCase()} roadmap`,
      ],
      emailBody: {
        hook,
        agitate,
        solution,
        fullText,
      },
      followUp: {
        day: 3,
        body: `Hi {{first_name}},\n\nWanted to float this to the top of your inbox in case ${primaryTrigger.toLowerCase()} is on your roadmap this quarter. Would a 1-page breakdown of how we achieved this for similar teams be helpful?\n\nBest,\n{{sender_name}}`,
      },
    },
    n8nWorkflowJson,
    agentSkillMd,
    routineInstructions,
  };
}


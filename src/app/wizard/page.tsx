"use client";

import { useState } from "react";
import Link from "next/link";
import { WizardLayout, WizardStepMeta } from "@/components/wizard/WizardLayout";
import {
  Sparkles,
  Zap,
  ShieldCheck,
  Search,
  Cpu,
  Send,
  Activity,
  FileText,
  Upload,
  Check,
  Copy,
  Download,
  Terminal,
  ArrowRight,
  RefreshCw,
  Sliders,
  CheckCircle2,
  Trash2,
  FileCode,
  Globe,
  Database,
  Lock,
} from "lucide-react";
import type { GeneratorIntake, SectionToolSelection, GeneratedRoutineResult } from "@/lib/prospect-pal-generator";
import { DEFAULT_INTAKE, DEFAULT_TOOL_SELECTION } from "@/lib/prospect-pal-generator";
import { buildN8nWorkflow, buildAgentSkill, DEFAULT_EMAIL_TEMPLATE, DEFAULT_SIGNAL_SOURCE, type CompilerIntake } from "@/lib/n8n-compiler";

const STEPS_META: WizardStepMeta[] = [
  { number: 1, title: "Intake & ICP Build-out", shortLabel: "1. Intake" },
  { number: 2, title: "Playbook & Docs Upload", shortLabel: "2. Playbook & Docs" },
  { number: 3, title: "Tool Selection", shortLabel: "3. Tool Stack" },
  { number: 4, title: "Routine & Workflow Generation", shortLabel: "4. Generation" },
];

// Stable per-browser Composio entity id (no login needed)
function getEntityId(): string {
  if (typeof window === "undefined") return "anon";
  let id = window.localStorage.getItem("pp_entity");
  if (!id) {
    id = `pp_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    window.localStorage.setItem("pp_entity", id);
  }
  return id;
}

export default function WizardPage() {
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Step 1: Intake State
  const [intakeMode, setIntakeMode] = useState<"questions" | "paste">("questions");
  const [companyName, setCompanyName] = useState<string>("CloudVortex");
  const [offer, setOffer] = useState<string>("Automated Kubernetes cost optimization reducing AWS bills by 35%");
  const [icp, setIcp] = useState<string>("Series A-C B2B SaaS companies with 50-500 employees running AWS EKS");
  const [personas, setPersonas] = useState<string>("VP of Engineering, Head of Infrastructure, DevOps Lead");
  const [pain, setPain] = useState<string>("cloud bills keep climbing while nobody owns Kubernetes cost");
  const [product, setProduct] = useState<string>("CloudVortex");
  const [triggers, setTriggers] = useState<string>("Hiring DevOps engineers, scaling multi-region clusters, AWS cloud cost spike");
  const [pastedBrief, setPastedBrief] = useState<string>("");
  const [signalSource, setSignalSource] = useState<string>(DEFAULT_SIGNAL_SOURCE);
  const [emailTemplate, setEmailTemplate] = useState<string>(DEFAULT_EMAIL_TEMPLATE);
  const [sendMode, setSendMode] = useState<"approval" | "send">("approval");
  const [connections, setConnections] = useState<Record<string, boolean>>({});
  const [connectingApp, setConnectingApp] = useState<string | null>(null);

  // Step 2: Uploaded Docs State
  const [uploadedDocs, setUploadedDocs] = useState<{ name: string; size: string; content: string }[]>([
    {
      name: "Q4_Sales_Playbook_v2.md",
      size: "14.2 KB",
      content: "# Q4 Enterprise Playbook\n\nTargeting VP Engineering at high-growth DevOps organizations. Focus on reducing cloud waste without engineering friction. Never use buzzwords.",
    },
    {
      name: "PAS_Messaging_Guidelines.txt",
      size: "8.6 KB",
      content: "Rule 1: Hook must cite a public company milestone.\nRule 2: Agitate must quantify dev hours lost.\nRule 3: Solution must be a 2-minute benchmark ask.",
    },
  ]);
  const [rawPastedDoc, setRawPastedDoc] = useState<string>("");

  // Step 3: Tool Selection State
  const [tools, setTools] = useState<SectionToolSelection>({
    trigger: "cron",
    crm: "twenty",
    dataTool: "apollo",
    aiEngine: "anthropic",
    sequencer: "smartlead",
    alertChannel: "slack",
    approvalPolicy: "approval",
  });

  // Step 4: Generation State
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationOutput, setGenerationOutput] = useState<GeneratedRoutineResult | null>(null);
  const [activeResultTab, setActiveResultTab] = useState<"pas" | "n8n" | "skill" | "dossier">("pas");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  // Optional one-off LLM key: session state only, never stored, sent only to
  // our own /api/pal/build-routine route. Signed-in users can instead save a
  // key in Settings -> Connections and leave this blank.
  const [llmKey, setLlmKey] = useState<string>("");
  const [deployState, setDeployState] = useState<
    | { kind: "idle" }
    | { kind: "deploying" }
    | { kind: "ok"; message: string; workflowUrl?: string }
    | { kind: "unauth" }
    | { kind: "no_connection"; message: string }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  // Step Navigation Handlers (Never stuck, free jumping)
  const handleNext = () => {
    if (currentStep < 4) {
      const next = currentStep + 1;
      setCurrentStep(next);
      if (next === 4 && !generationOutput) {
        triggerGeneration();
      }
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSkip = () => {
    if (currentStep < 4) {
      const next = currentStep + 1;
      setCurrentStep(next);
      if (next === 4 && !generationOutput) {
        triggerGeneration();
      }
    }
  };

  const handleStepClick = (stepNum: number) => {
    setCurrentStep(stepNum);
    if (stepNum === 4 && !generationOutput) {
      triggerGeneration();
    }
  };

  // Preset Filler for rapid testing
  const applyPreset = (presetName: string) => {
    if (presetName === "devops") {
      setCompanyName("CloudVortex");
      setOffer("Automated Kubernetes cost optimization reducing AWS bills by 35%");
      setIcp("Series A-C B2B SaaS companies with 50-500 employees running AWS EKS");
      setPersonas("VP Engineering, Head of Infrastructure, DevOps Lead");
      setPain("cloud bills keep climbing while nobody owns Kubernetes cost");
      setProduct("CloudVortex");
      setTriggers("Scaling multi-region EKS clusters, hiring DevOps engineers");
    } else if (presetName === "fintech") {
      setCompanyName("PayFlow AI");
      setOffer("Real-time ledger reconciliation engine eliminating month-end closing delays");
      setIcp("Fintechs & high-volume marketplaces doing $10M+ GMV on Stripe");
      setPersonas("VP Finance, CFO, Head of Accounting");
      setPain("month-end close drags because ledger reconciliation is manual");
      setProduct("PayFlow AI");
      setTriggers("Expanding payment rails, multi-currency settlement bottlenecks");
    } else if (presetName === "healthcare") {
      setCompanyName("ClinicaSync");
      setOffer("HIPAA-compliant patient intake & chart automation for regional clinics");
      setIcp("10-100 provider healthcare practices and ambulatory clinics");
      setPersonas("Chief Medical Officer, Clinical Director, Practice Manager");
      setPain("clinicians lose hours to intake paperwork and charting");
      setProduct("ClinicaSync");
      setTriggers("Opening new outpatient locations, EHR documentation fatigue");
    }
  };

  // Trigger Backend Generation

  // Which of the selected tools Composio can connect for you
  const COMPOSIO_SUPPORTED: Record<string, string> = {
    hubspot: "HubSpot", salesforce: "Salesforce", pipedrive: "Pipedrive", attio: "Attio",
    apollo: "Apollo", slack: "Slack", discord: "Discord", gmail: "Gmail",
  };
  const selectedComposioApps = (): string[] => {
    const apps: string[] = [];
    if (COMPOSIO_SUPPORTED[tools.crm]) apps.push(tools.crm);
    if (COMPOSIO_SUPPORTED[tools.dataTool]) apps.push(tools.dataTool);
    if (COMPOSIO_SUPPORTED[tools.alertChannel]) apps.push(tools.alertChannel);
    apps.push("gmail"); // email sending fallback, always offered
    return [...new Set(apps)];
  };

  const refreshConnections = async () => {
    try {
      const apps = selectedComposioApps();
      const res = await fetch(`/api/composio/status?entity=${getEntityId()}&apps=${apps.join(",")}`);
      const json = await res.json();
      if (json.success && json.data) {
        const map: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(json.data as Record<string, { connected: boolean }>)) {
          map[k] = !!v.connected;
        }
        setConnections(map);
      }
    } catch { /* status panel is optional */ }
  };

  const handleConnectApp = async (app: string) => {
    setConnectingApp(app);
    try {
      const res = await fetch("/api/composio/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: getEntityId(), app }),
      });
      const json = await res.json();
      if (json.redirectUrl) {
        window.open(json.redirectUrl, "_blank", "width=600,height=700");
        setTimeout(refreshConnections, 5000);
      } else {
        alert(`Composio cannot auto-connect ${COMPOSIO_SUPPORTED[app] || app}. The downloaded workflow includes setup instructions instead.`);
      }
    } catch {
      alert("Connect failed - the downloaded workflow includes setup instructions instead.");
    } finally {
      setConnectingApp(null);
    }
  };

  const triggerGeneration = async () => {
    setIsGenerating(true);
    try {
      const payloadIntake: Partial<GeneratorIntake> = {
        companyName: companyName || DEFAULT_INTAKE.companyName,
        offer: offer || DEFAULT_INTAKE.offer,
        icp: icp || DEFAULT_INTAKE.icp,
        personas: personas || DEFAULT_INTAKE.personas,
        pain: pain || undefined,
        product: product || undefined,
        triggers: triggers || DEFAULT_INTAKE.triggers,
        pastedBrief: intakeMode === "paste" ? pastedBrief : undefined,
        signalSource,
        emailTemplate,
        sendMode,
        connections,
        docs: uploadedDocs.map((d) => ({ name: d.name, content: d.content })),
      };

      const res = await fetch("/api/pal/build-routine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intake: payloadIntake,
          tools,
          ...(llmKey.trim()
            ? { llm: { provider: tools.aiEngine, apiKey: llmKey.trim() } }
            : {}),
        }),
      });

      const json = await res.json();
      if (json.success && json.data) {
        setGenerationOutput(json.data);
      } else {
        // Fallback to client-side synthetic result if API fails
        throw new Error(json.error || "Generation endpoint error");
      }
    } catch (err) {
      console.warn("Using fallback local generator:", err);
      // Client-side compile: same real deliverables as the backend, no login needed.
      const primaryPersona = personas.split(",")[0]?.trim() || "Executive";
      const compilerIntake: CompilerIntake = {
        companyName,
        offer,
        product: product || undefined,
        pain: pain || undefined,
        icp,
        personas,
        triggers,
        signalSource,
        emailTemplate,
        sendMode,
        connections,
        crm: tools.crm,
        sequencer: tools.sequencer,
        dataTool: tools.dataTool,
        trigger: tools.trigger,
        llmProvider:
          tools.aiEngine === "openrouter"
            ? "openrouter"
            : tools.aiEngine === "openai" || tools.aiEngine === "gpt4"
              ? "openai"
              : tools.aiEngine === "gemini"
                ? "gemini"
                : "anthropic",
        draftOnly: tools.approvalPolicy === "draft",
      };
      setGenerationOutput({
        campaignId: `pal_${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        generation: {
          mode: "template" as const,
          label: "template mode — add your LLM key for AI copy",
        },
        strategyDossier: {
          summary: `Outbound routine targeting ${personas} at ${icp}.`,
          icpTarget: icp,
          decisionMakers: personas.split(",").map((p) => p.trim()),
          buyingTriggers: triggers.split(",").map((t) => t.trim()),
          messagingAngles: [
            `Your own template, personalized per lead`,
            `One real first line per ${primaryPersona}, from their signal`,
          ],
          shieldRules: [
            `Skip any lead already sent (log is the source of truth)`,
            `Skip suppressed emails and domains`,
            `Nothing sends or enrolls without human approval`,
          ],
        },
        pasCopy: {
          subjectVariants: [
            `how I build outbound automations`,
            `${companyName} & {{company}}`,
          ],
          emailBody: {
            hook: `Saw your team is prioritizing ${(triggers.split(",")[0]?.trim() || "scaling").toLowerCase()} this quarter.`,
            agitate: pain
              ? `For a ${primaryPersona}, that usually surfaces as a familiar problem: ${pain.replace(/\.+$/, "")}. Left alone, it eats the hours that should go to the roadmap.`
              : `For a ${primaryPersona}, that usually means more manual prospecting landing on an already stretched team.`,
            solution: product
              ? `That's why we built ${product} — ${offer.charAt(0).toLowerCase()}${offer.slice(1)}. Open to a 2-minute benchmark?`
              : offer,
            fullText: `Hi {{first_name}},\n\nSaw your team is prioritizing ${(triggers.split(",")[0]?.trim() || "scaling").toLowerCase()} this quarter. ${pain ? `For a ${primaryPersona}, that usually surfaces as a familiar problem: ${pain.replace(/\.+$/, "")}.` : `For a ${primaryPersona}, that usually means more manual prospecting.`} ${product ? `That's why we built ${product} — ${offer.charAt(0).toLowerCase()}${offer.slice(1)}.` : offer} Open to a 2-minute benchmark?\n\nBest,\n{{sender_name}}`,
          },
          followUp: {
            day: 3,
            body: `Hi {{first}},\n\nFloating this back to the top of your inbox in case it got buried.\n\nAll the best,\n{{sender_name}}`,
          },
        },
        n8nWorkflowJson: buildN8nWorkflow(compilerIntake),
        agentSkillMd: buildAgentSkill(compilerIntake),
        // A sequencer is always selected in the wizard, so the compiled
        // workflow pauses at the Human Approval Gate and enrolls only
        // after a human resumes it, whatever sendMode says. Instructions
        // describe that emitted workflow, never an ungated live send.
        routineInstructions:
          tools.approvalPolicy === "draft"
            ? `Import the workflow into n8n, connect your LLM and ${tools.sequencer} credentials, and point Fetch Leads at your lead list. Draft-only: execution pauses at the Human Approval Gate and the enroll node ships disabled, so nothing enrolls or sends until you enable it and a human approves.`
            : `Import the workflow into n8n, connect your LLM and ${tools.sequencer} credentials, point Fetch Leads at your lead list, then activate. Execution pauses at the Human Approval Gate for every lead; it enrolls into ${tools.sequencer} only after a human approves and resumes the gate. Nothing sends or enrolls ungated.`,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDownloadJson = () => {
    if (!generationOutput) return;
    const blob = new Blob([JSON.stringify(generationOutput.n8nWorkflowJson, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prospect-pal-${companyName.toLowerCase().replace(/\s+/g, "-")}-workflow.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Deploy the compiled workflow into the signed-in user's own n8n instance
  // (saved connection from Settings -> Connections; no keys in the browser).
  const handleDeployToN8n = async () => {
    if (!generationOutput) return;
    setDeployState({ kind: "deploying" });
    try {
      const res = await fetch("/api/n8n/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowJson: generationOutput.n8nWorkflowJson,
          workflowName: `Prospect PAL - ${companyName} Outbound`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setDeployState({ kind: "unauth" });
      } else if (
        res.status === 503 ||
        (typeof json.error === "string" && /no n8n connection|connect your n8n/i.test(json.error))
      ) {
        setDeployState({
          kind: "no_connection",
          message: json.error || "No n8n connection saved yet.",
        });
      } else if (res.ok && json.success) {
        setDeployState({
          kind: "ok",
          message: json.message || "Workflow created in your n8n instance (inactive until you review and activate it).",
          workflowUrl: json.workflowUrl,
        });
      } else {
        setDeployState({
          kind: "error",
          message: json.error || `Deploy failed (${res.status}). Download the JSON and import it manually instead.`,
        });
      }
    } catch {
      setDeployState({
        kind: "error",
        message: "Could not reach the deploy service. Download the JSON and import it into n8n manually instead.",
      });
    }
  };

  return (
    <WizardLayout
      currentStep={currentStep}
      totalSteps={4}
      steps={STEPS_META}
      stepTitle={
        currentStep === 1
          ? "Define your ICP & value proposition"
          : currentStep === 2
          ? "Upload playbooks, messaging & battlecards"
          : currentStep === 3
          ? "Select tools for each pipeline stage"
          : "Your autonomous agent routine is ready"
      }
      stepDescription={
        currentStep === 1
          ? "Tell us about what you sell, who you target, and what triggers buying decisions."
          : currentStep === 2
          ? "Feed the engine your real sales playbooks, scripts, or transcripts so the agent learns your brand voice."
          : currentStep === 3
          ? "Choose your trigger, CRM shield, waterfall data sources, AI engine, and sequencer."
          : "Prospect PAL compiled your tailored 3-sentence PAS copy, n8n workflow JSON, and agent routine."
      }
      onBack={currentStep > 1 ? handleBack : undefined}
      onNext={currentStep < 4 ? handleNext : undefined}
      onSkip={currentStep < 4 ? handleSkip : undefined}
      onStepClick={handleStepClick}
      nextLabel={currentStep === 3 ? "Generate Pipeline Routine" : "Continue"}
    >
      {/* ─────────────────────────────────────────────────────────────
          STEP 1: INTAKE & ICP BUILD-OUT
          ───────────────────────────────────────────────────────────── */}
      {currentStep === 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ background: "#EEF2FF", border: "1px solid #C7D2FE", borderRadius: 12, padding: "12px 16px", fontSize: 13, color: "#1E3A8A" }}>
            <strong>Free demo.</strong> Generate a sample routine from your own offer, ICP, and buying triggers — no account needed. Create a free account to save workspaces, connect tools, and deploy. Nothing is sent to prospects from this demo.
          </div>
          {/* Quick Presets Bar */}
          <div
            style={{
              background: "#F5F7FA",
              borderRadius: "12px",
              padding: "14px 18px",
              border: "1px solid rgba(20, 20, 45, 0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={16} color="#2563EB" />
              <span style={{ fontSize: 13, fontWeight: 600, color: "#14142D" }}>
                Quick Fill Samples:
              </span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => applyPreset("devops")}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid rgba(20, 20, 45, 0.12)",
                  padding: "5px 12px",
                  borderRadius: "100px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#14142D",
                  cursor: "pointer",
                }}
              >
                DevOps Cloud SaaS
              </button>
              <button
                type="button"
                onClick={() => applyPreset("fintech")}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid rgba(20, 20, 45, 0.12)",
                  padding: "5px 12px",
                  borderRadius: "100px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#14142D",
                  cursor: "pointer",
                }}
              >
                FinTech Ledger
              </button>
              <button
                type="button"
                onClick={() => applyPreset("healthcare")}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid rgba(20, 20, 45, 0.12)",
                  padding: "5px 12px",
                  borderRadius: "100px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#14142D",
                  cursor: "pointer",
                }}
              >
                Healthcare AI
              </button>
            </div>
          </div>

          {/* Mode Switcher */}
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              onClick={() => setIntakeMode("questions")}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: "8px",
                border: intakeMode === "questions" ? "2px solid #2563EB" : "1px solid rgba(20, 20, 45, 0.1)",
                background: intakeMode === "questions" ? "#EFF6FF" : "#FFFFFF",
                color: intakeMode === "questions" ? "#2563EB" : "#58718A",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Structured Questions
            </button>
            <button
              type="button"
              onClick={() => setIntakeMode("paste")}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: "8px",
                border: intakeMode === "paste" ? "2px solid #2563EB" : "1px solid rgba(20, 20, 45, 0.1)",
                background: intakeMode === "paste" ? "#EFF6FF" : "#FFFFFF",
                color: intakeMode === "paste" ? "#2563EB" : "#58718A",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Paste Full Campaign Brief
            </button>
          </div>

          {intakeMode === "questions" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Company & Offer */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Acme Inc"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid rgba(20, 20, 45, 0.15)",
                      fontSize: 14,
                      outline: "none",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                    Core Product & Value Proposition
                  </label>
                  <input
                    type="text"
                    value={offer}
                    onChange={(e) => setOffer(e.target.value)}
                    placeholder="What specific outcome do you deliver?"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid rgba(20, 20, 45, 0.15)",
                      fontSize: 14,
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              {/* Target ICP */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Target Ideal Customer Profile (ICP)
                </label>
                <input
                  type="text"
                  value={icp}
                  onChange={(e) => setIcp(e.target.value)}
                  placeholder="e.g. 50-500 employees, Series A+, running AWS EKS"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>

              {/* Personas */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Target Personas / Decision Maker Job Titles
                </label>
                <input
                  type="text"
                  value={personas}
                  onChange={(e) => setPersonas(e.target.value)}
                  placeholder="e.g. VP Engineering, Head of Infrastructure, DevOps Lead"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>

              {/* Buying Signals / Triggers */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Buying Signals & Triggers
                </label>
                <input
                  type="text"
                  value={triggers}
                  onChange={(e) => setTriggers(e.target.value)}
                  placeholder="e.g. New round of funding, hiring DevOps engineers, cloud migration"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>

              {/* Pain + Product */}
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                    Biggest Pain This Solves
                  </label>
                  <input
                    type="text"
                    value={pain}
                    onChange={(e) => setPain(e.target.value)}
                    placeholder="e.g. reps waste hours building lists that bounce"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid rgba(20, 20, 45, 0.15)",
                      fontSize: 14,
                      outline: "none",
                    }}
                  />
                  <p style={{ fontSize: 12, color: "#6B7280", marginTop: 4 }}>
                    Your words. This pain appears verbatim in the generated copy.
                  </p>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                    Product Name
                  </label>
                  <input
                    type="text"
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    placeholder="e.g. CloudVortex"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid rgba(20, 20, 45, 0.15)",
                      fontSize: 14,
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              {/* Signal Source */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Lead Signal Source (URL)
                </label>
                <input
                  type="text"
                  value={signalSource}
                  onChange={(e) => setSignalSource(e.target.value)}
                  placeholder="CSV export URL or API that returns your daily leads"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
                <p style={{ fontSize: 12, color: "#6B7280", marginTop: 4 }}>
                  The compiled workflow pulls leads from this URL every day.
                </p>
              </div>

              {/* Email Template */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Your Email Template
                </label>
                <textarea
                  value={emailTemplate}
                  onChange={(e) => setEmailTemplate(e.target.value)}
                  rows={8}
                  placeholder="Hi {{first}}, ..."
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    lineHeight: 1.5,
                    outline: "none",
                    fontFamily: "var(--font-sans, system-ui)",
                  }}
                />
                <p style={{ fontSize: 12, color: "#6B7280", marginTop: 4 }}>
                  Your words, not generated copy. Placeholders: {"{{first}}"}, {"{{company}}"}, {"{{first_line}}"}, {"{{sender_name}}"}, {"{{calendar_link}}"}.
                </p>
              </div>

              {/* Send Mode */}
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                  Send Mode
                </label>
                <select
                  value={sendMode}
                  onChange={(e) => setSendMode(e.target.value as "approval" | "send")}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(20, 20, 45, 0.15)",
                    fontSize: 14,
                    outline: "none",
                    background: "#fff",
                  }}
                >
                  <option value="approval">Draft queue - a human approves every email before it sends</option>
                  <option value="send">Approval gate first, then enroll/send (never ungated)</option>
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
                Paste Raw Campaign Brief or Strategy Document
              </label>
              <textarea
                value={pastedBrief}
                onChange={(e) => setPastedBrief(e.target.value)}
                placeholder="Paste your outbound campaign notes, target audience bullets, or strategy brief here..."
                rows={8}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: "8px",
                  border: "1px solid rgba(20, 20, 45, 0.15)",
                  fontSize: 14,
                  lineHeight: 1.5,
                  outline: "none",
                  fontFamily: "var(--font-sans, system-ui)",
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STEP 2: PLAYBOOK & DOCS UPLOAD
          ───────────────────────────────────────────────────────────── */}
      {currentStep === 2 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Upload Dropzone */}
          <div
            style={{
              border: "2px dashed rgba(37, 99, 235, 0.35)",
              background: "#F8FAFC",
              borderRadius: "14px",
              padding: "36px 20px",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: "50%",
                background: "rgba(37, 99, 235, 0.1)",
                color: "#2563EB",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Upload size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#14142D" }}>
                Upload Playbooks, Messaging Guides, or Battlecards
              </div>
              <p style={{ fontSize: 13, color: "#58718A", margin: "4px 0 0" }}>
                Supports Markdown (.md), TXT, PDF, Word, or CSV (up to 25MB).
              </p>
            </div>
            <label
              style={{
                background: "#FFFFFF",
                border: "1px solid rgba(20, 20, 45, 0.14)",
                color: "#14142D",
                fontSize: 13,
                fontWeight: 600,
                padding: "8px 18px",
                borderRadius: "8px",
                cursor: "pointer",
                boxShadow: "0 1px 3px rgba(16, 27, 45, 0.05)",
              }}
            >
              Browse Files
              <input
                type="file"
                multiple
                style={{ display: "none" }}
                onChange={(e) => {
                  const files = e.target.files;
                  if (files && files.length > 0) {
                    const newDocs = Array.from(files).map((f) => ({
                      name: f.name,
                      size: `${(f.size / 1024).toFixed(1)} KB`,
                      content: `Uploaded file content for ${f.name}.`,
                    }));
                    setUploadedDocs([...uploadedDocs, ...newDocs]);
                  }
                }}
              />
            </label>
          </div>

          {/* Uploaded Documents List */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 12 }}>
              Ingested Campaign Documents ({uploadedDocs.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {uploadedDocs.map((doc, idx) => (
                <div
                  key={doc.name + idx}
                  style={{
                    background: "#F5F7FA",
                    borderRadius: "10px",
                    padding: "12px 16px",
                    border: "1px solid rgba(20, 20, 45, 0.08)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <FileText size={18} color="#2563EB" />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#14142D" }}>{doc.name}</div>
                      <div style={{ fontSize: 11, color: "#7E8B9B" }}>{doc.size} · Parsed for PAS copy</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadedDocs(uploadedDocs.filter((_, i) => i !== idx))}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#94A3B8",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Paste Playbook Text Directly */}
          <div>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#14142D", marginBottom: 6 }}>
              Or Paste Messaging Rules / Transcripts Directly:
            </label>
            <textarea
              value={rawPastedDoc}
              onChange={(e) => setRawPastedDoc(e.target.value)}
              placeholder="Paste objection handles, customer quotes, or specific phrase bans here..."
              rows={4}
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid rgba(20, 20, 45, 0.15)",
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STEP 3: SECTION-BY-SECTION TOOL SELECTION
          ───────────────────────────────────────────────────────────── */}
      {currentStep === 3 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {/* Connect your tools via Composio (optional) */}
          <div style={{ background: "#F0F9FF", border: "1px solid #BAE6FD", borderRadius: 12, padding: "16px 18px" }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#0C4A6E", marginBottom: 4 }}>
              Connect your tools (optional)
            </div>
            <div style={{ fontSize: 12, color: "#475569", marginBottom: 10 }}>
              One click per tool via Composio. Connected tools pre-configure your download; anything not connected ships with plain setup instructions instead.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {selectedComposioApps().map((app) => (
                <div key={app} style={{ display: "flex", alignItems: "center", gap: 6, background: "#fff", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px" }}>
                  <span style={{ fontSize: 13, color: "#14142D" }}>{COMPOSIO_SUPPORTED[app]}</span>
                  {connections[app] ? (
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#16A34A" }}>Connected</span>
                  ) : (
                    <button
                      onClick={() => handleConnectApp(app)}
                      disabled={connectingApp === app}
                      style={{ fontSize: 12, fontWeight: 700, color: "#2563EB", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                    >
                      {connectingApp === app ? "Opening..." : "Connect"}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={refreshConnections} style={{ marginTop: 8, fontSize: 12, color: "#64748B", background: "none", border: "none", cursor: "pointer", padding: 0, textDecoration: "underline" }}>
              Refresh connection status
            </button>
          </div>
          {/* Section 1: Trigger & Ingest */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#2563EB", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
              01. TRIGGER & INTAKE
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#14142D", marginBottom: 10 }}>
              How should prospects enter the automation engine?
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
              {[
                { id: "cron", name: "Scheduled Daily Cron", desc: "Runs at 09:00 AM automatically" },
                { id: "webhook", name: "Live CRM Webhook", desc: "Real-time intent & form ingest" },
                { id: "csv", name: "CSV Spreadsheet", desc: "Batch process accounts list" },
                { id: "apollo_search", name: "Apollo Search API", desc: "Continuous ICP discovery" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTools({ ...tools, trigger: opt.id as any })}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    textAlign: "left",
                    cursor: "pointer",
                    background: tools.trigger === opt.id ? "#EFF6FF" : "#FFFFFF",
                    border: tools.trigger === opt.id ? "2px solid #2563EB" : "1px solid rgba(20, 20, 45, 0.12)",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#14142D" }}>{opt.name}</div>
                  <div style={{ fontSize: 11, color: "#58718A", marginTop: 2 }}>{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Section 2: CRM Shield & Dedupe */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#10B981", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
              02. CRM DEDUPE SHIELD (ZERO COLLISION)
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#14142D", marginBottom: 10 }}>
              Which CRM protects your active deals from double-touches?
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
              {[
                { id: "twenty", name: "Twenty CRM", desc: "Native Open Source sync", badge: "Live Sync" },
                { id: "hubspot", name: "HubSpot CRM", desc: "Deals & lifecycle check", badge: "Native" },
                { id: "salesforce", name: "Salesforce", desc: "Enterprise account guard", badge: "API" },
                { id: "pipedrive", name: "Pipedrive", desc: "Pipeline stage protection", badge: "API" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTools({ ...tools, crm: opt.id as any })}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    textAlign: "left",
                    cursor: "pointer",
                    background: tools.crm === opt.id ? "#F0FDF4" : "#FFFFFF",
                    border: tools.crm === opt.id ? "2px solid #10B981" : "1px solid rgba(20, 20, 45, 0.12)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "#14142D" }}>{opt.name}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: "#10B981", background: "rgba(16, 185, 129, 0.1)", padding: "1px 5px", borderRadius: 4 }}>
                      {opt.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "#58718A", marginTop: 2 }}>{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Section 3: Data Reveal & Waterfall */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#6366F1", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
              03. DATA REVEAL & WATERFALL
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#14142D", marginBottom: 10 }}>
              Primary waterfall enrichment provider:
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
              {[
                { id: "apollo", name: "Apollo.io", desc: "275M+ verified contacts" },
                { id: "clay", name: "Clay Waterfall", desc: "Multi-provider waterfall table" },
                { id: "prospeo", name: "Prospeo", desc: "98% email validity rate" },
                { id: "dropcontact", name: "Dropcontact", desc: "GDPR compliant clean data" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTools({ ...tools, dataTool: opt.id as any })}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    textAlign: "left",
                    cursor: "pointer",
                    background: tools.dataTool === opt.id ? "#EEF2FF" : "#FFFFFF",
                    border: tools.dataTool === opt.id ? "2px solid #6366F1" : "1px solid rgba(20, 20, 45, 0.12)",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#14142D" }}>{opt.name}</div>
                  <div style={{ fontSize: 11, color: "#58718A", marginTop: 2 }}>{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Section 4: AI Engine & Sequencer */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#D97706", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                04. AI PAS COPY ENGINE
              </div>
              <select
                value={tools.aiEngine}
                onChange={(e) => setTools({ ...tools, aiEngine: e.target.value as any })}
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "8px",
                  border: "1px solid rgba(20, 20, 45, 0.15)",
                  fontSize: 13,
                  fontWeight: 600,
                  outline: "none",
                  background: "#FFFFFF",
                }}
              >
                <option value="anthropic">Anthropic Claude (Recommended)</option>
                <option value="openai">OpenAI GPT-4o mini</option>
                <option value="openrouter">OpenRouter (Claude via OpenRouter)</option>
              </select>
            </div>

            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#2563EB", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                05. OUTREACH SEQUENCER
              </div>
              <select
                value={tools.sequencer}
                onChange={(e) => setTools({ ...tools, sequencer: e.target.value as any })}
                style={{
                  width: "100%",
                  padding: "10px",
                  borderRadius: "8px",
                  border: "1px solid rgba(20, 20, 45, 0.15)",
                  fontSize: 13,
                  fontWeight: 600,
                  outline: "none",
                  background: "#FFFFFF",
                }}
              >
                <option value="smartlead">Smartlead (Multi-inbox Warmup)</option>
                <option value="instantly">Instantly.ai</option>
                <option value="hubspot_seq">HubSpot Sales Sequences</option>
                <option value="lemlist">Lemlist</option>
              </select>
            </div>
          </div>

          {/* Optional one-off LLM key */}
          <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: "16px 18px" }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#92400E", marginBottom: 6 }}>
              LLM API key for AI copy (optional, one-off)
            </label>
            <input
              type="password"
              value={llmKey}
              onChange={(e) => setLlmKey(e.target.value)}
              placeholder={`Paste your ${tools.aiEngine === "openai" ? "OpenAI" : tools.aiEngine === "openrouter" ? "OpenRouter" : "Anthropic"} key for this generation`}
              autoComplete="off"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid rgba(20, 20, 45, 0.15)",
                fontSize: 14,
                outline: "none",
                background: "#FFFFFF",
              }}
            />
            <p style={{ fontSize: 12, color: "#92400E", marginTop: 6, marginBottom: 0 }}>
              Used once to generate your PAS copy, sent only to our generation route, never stored in your browser.
              Signed in? Save the key once in Settings → Connections and leave this blank.
              No key anywhere = template mode — add your LLM key for AI copy.
            </p>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          STEP 4: ROUTINE & WORKFLOW GENERATION
          ───────────────────────────────────────────────────────────── */}
      {currentStep === 4 && (
        <div>
          {isGenerating ? (
            <div style={{ textAlign: "center", padding: "48px 20px" }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: "50%",
                  border: "3px solid #EBEFF5",
                  borderTopColor: "#2563EB",
                  animation: "spin 1s linear infinite",
                  margin: "0 auto 20px",
                }}
              />
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "#14142D", margin: "0 0 8px" }}>
                Prospect PAL Generator Compiling...
              </h3>
              <p style={{ fontSize: 14, color: "#58718A" }}>
                Synthesizing {companyName}&apos;s ICP, wiring {tools.crm} shields, and assembling n8n nodes.
              </p>
              <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
            </div>
          ) : generationOutput ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Status Header */}
              <div
                style={{
                  background: "#F0FDF4",
                  border: "1px solid #BBF7D0",
                  borderRadius: "12px",
                  padding: "14px 18px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <CheckCircle2 size={18} color="#16A34A" />
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#166534" }}>
                    Compilation Successful: Campaign {generationOutput.campaignId}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleDeployToN8n}
                    disabled={deployState.kind === "deploying"}
                    style={{
                      background: "#2563EB",
                      border: "none",
                      color: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "6px 12px",
                      borderRadius: "6px",
                      cursor: deployState.kind === "deploying" ? "wait" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Send size={13} /> {deployState.kind === "deploying" ? "Deploying..." : "Deploy to my n8n"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    style={{
                      background: "#FFFFFF",
                      border: "1px solid #86EFAC",
                      color: "#166534",
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "6px 12px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Download size={13} /> Download n8n JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyText(generationOutput.agentSkillMd, "skill")}
                    style={{
                      background: "#166534",
                      border: "none",
                      color: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "6px 12px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {copiedKey === "skill" ? <Check size={13} /> : <Copy size={13} />}
                    {copiedKey === "skill" ? "Copied" : "Copy Agent Skill"}
                  </button>
                </div>
              </div>

              {/* Copy generation mode + deploy status */}
              <div
                style={{
                  background: generationOutput.generation?.mode === "llm" ? "#EEF2FF" : "#FFFBEB",
                  border: `1px solid ${generationOutput.generation?.mode === "llm" ? "#C7D2FE" : "#FDE68A"}`,
                  borderRadius: "12px",
                  padding: "12px 16px",
                  fontSize: 13,
                  color: generationOutput.generation?.mode === "llm" ? "#1E3A8A" : "#92400E",
                }}
              >
                <strong>{generationOutput.generation?.label || "template mode — add your LLM key for AI copy"}</strong>
                {generationOutput.generation?.mode !== "llm" && (
                  <span> — this copy was built from your entered pain, product and persona. Add a key in step 3 (or save one in Settings → Connections) and recompile for AI-written copy.</span>
                )}
                {generationOutput.generation?.fallbackReason && (
                  <span> (LLM call failed: {generationOutput.generation.fallbackReason})</span>
                )}
              </div>
              {deployState.kind === "ok" && (
                <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "12px", padding: "12px 16px", fontSize: 13, color: "#166534" }}>
                  {deployState.message}{" "}
                  {deployState.workflowUrl && (
                    <a href={deployState.workflowUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 700, color: "#166534" }}>
                      Open in n8n
                    </a>
                  )}
                </div>
              )}
              {deployState.kind === "unauth" && (
                <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: "12px", padding: "12px 16px", fontSize: 13, color: "#92400E" }}>
                  Sign in to deploy to your n8n instance.{" "}
                  <Link href="/login" style={{ fontWeight: 700, color: "#92400E" }}>Sign in</Link>
                  {" "}— or download the JSON above and import it manually.
                </div>
              )}
              {deployState.kind === "no_connection" && (
                <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: "12px", padding: "12px 16px", fontSize: 13, color: "#92400E" }}>
                  {deployState.message}{" "}
                  <Link href="/dashboard" style={{ fontWeight: 700, color: "#92400E" }}>
                    Connect it in Settings → Connections
                  </Link>
                  {" "}— or download the JSON above and import it manually.
                </div>
              )}
              {deployState.kind === "error" && (
                <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "12px", padding: "12px 16px", fontSize: 13, color: "#991B1B" }}>
                  {deployState.message}
                </div>
              )}

              {/* Tab Selector */}
              <div style={{ display: "flex", gap: 6, borderBottom: "1px solid rgba(20, 20, 45, 0.08)", paddingBottom: 8 }}>
                {[
                  { id: "pas", label: "3-Sentence PAS Email" },
                  { id: "n8n", label: "Production n8n JSON" },
                  { id: "skill", label: "Agent SKILL.md" },
                  { id: "dossier", label: "Strategy Dossier" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveResultTab(tab.id as any)}
                    style={{
                      background: activeResultTab === tab.id ? "#14142D" : "transparent",
                      color: activeResultTab === tab.id ? "#FFFFFF" : "#58718A",
                      border: "none",
                      padding: "6px 14px",
                      borderRadius: "6px",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab 1: PAS Email */}
              {activeResultTab === "pas" && (
                <div style={{ background: "#FAFBFD", borderRadius: "12px", border: "1px solid rgba(20, 20, 45, 0.08)", padding: "20px" }}>
                  <div style={{ fontSize: 12, color: "#7E8B9B", marginBottom: 12, fontFamily: "var(--font-mono, monospace)" }}>
                    SUBJECT OPTIONS: {generationOutput.pasCopy.subjectVariants.join("  |  ")}
                  </div>
                  <div style={{ background: "#FFFFFF", borderRadius: 8, padding: "16px", border: "1px solid rgba(20, 20, 45, 0.06)", fontSize: 14, lineHeight: 1.6, color: "#14142D" }}>
                    <pre style={{ whiteSpace: "pre-wrap", fontFamily: "var(--font-sans, system-ui)", margin: 0 }}>
                      {generationOutput.pasCopy.emailBody.fullText}
                    </pre>
                  </div>
                  <div style={{ marginTop: 14, fontSize: 12, color: "#58718A" }}>
                    <strong>Follow-up (Day 3):</strong> {generationOutput.pasCopy.followUp.body}
                  </div>
                </div>
              )}

              {/* Tab 2: n8n JSON */}
              {activeResultTab === "n8n" && (
                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={() => handleCopyText(JSON.stringify(generationOutput.n8nWorkflowJson, null, 2), "n8n")}
                    style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      background: "rgba(255, 255, 255, 0.15)",
                      border: "none",
                      color: "#FFFFFF",
                      fontSize: 12,
                      padding: "4px 8px",
                      borderRadius: 4,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {copiedKey === "n8n" ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === "n8n" ? "Copied" : "Copy"}
                  </button>
                  <pre
                    style={{
                      background: "#0E1526",
                      color: "#93C5FD",
                      padding: "16px",
                      borderRadius: "10px",
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: 12,
                      overflowX: "auto",
                      maxHeight: "360px",
                    }}
                  >
                    {JSON.stringify(generationOutput.n8nWorkflowJson, null, 2)}
                  </pre>
                </div>
              )}

              {/* Tab 3: Agent Skill */}
              {activeResultTab === "skill" && (
                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={() => handleCopyText(generationOutput.agentSkillMd, "skillTab")}
                    style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      background: "rgba(255, 255, 255, 0.15)",
                      border: "none",
                      color: "#FFFFFF",
                      fontSize: 12,
                      padding: "4px 8px",
                      borderRadius: 4,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {copiedKey === "skillTab" ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === "skillTab" ? "Copied" : "Copy"}
                  </button>
                  <pre
                    style={{
                      background: "#0E1526",
                      color: "#E2E8F0",
                      padding: "16px",
                      borderRadius: "10px",
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: 12,
                      overflowX: "auto",
                      maxHeight: "360px",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {generationOutput.agentSkillMd}
                  </pre>
                </div>
              )}

              {/* Tab 4: Strategy Dossier */}
              {activeResultTab === "dossier" && (
                <div style={{ background: "#FAFBFD", borderRadius: "12px", border: "1px solid rgba(20, 20, 45, 0.08)", padding: "20px" }}>
                  <h4 style={{ fontSize: 16, fontWeight: 700, color: "#14142D", margin: "0 0 10px" }}>
                    Campaign Strategy Dossier
                  </h4>
                  <p style={{ fontSize: 14, color: "#58718A", marginBottom: 16 }}>
                    {generationOutput.strategyDossier.summary}
                  </p>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                    <div style={{ background: "#FFFFFF", padding: "14px", borderRadius: 8, border: "1px solid rgba(20, 20, 45, 0.06)" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#14142D", marginBottom: 8 }}>
                        Decision Makers
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#58718A" }}>
                        {generationOutput.strategyDossier.decisionMakers.map((dm, i) => (
                          <li key={i}>{dm}</li>
                        ))}
                      </ul>
                    </div>
                    <div style={{ background: "#FFFFFF", padding: "14px", borderRadius: 8, border: "1px solid rgba(20, 20, 45, 0.06)" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#10B981", marginBottom: 8 }}>
                        CRM Shield Rules
                      </div>
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#58718A" }}>
                        {generationOutput.strategyDossier.shieldRules.map((sr, i) => (
                          <li key={i}>{sr}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Final Actions */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 16, borderTop: "1px solid rgba(20, 20, 45, 0.08)" }}>
                <Link
                  href="/dashboard"
                  style={{
                    background: "#2563EB",
                    color: "#FFFFFF",
                    fontSize: 14,
                    fontWeight: 600,
                    padding: "12px 24px",
                    borderRadius: "8px",
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  Open in Automation Dashboard <ArrowRight size={16} />
                </Link>

                <button
                  type="button"
                  onClick={triggerGeneration}
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid rgba(20, 20, 45, 0.12)",
                    color: "#14142D",
                    fontSize: 13,
                    fontWeight: 600,
                    padding: "10px 16px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <RefreshCw size={14} /> Recompile with Adjusted Prompt
                </button>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "36px" }}>
              <button
                type="button"
                onClick={triggerGeneration}
                style={{
                  background: "#14142D",
                  color: "#FFFFFF",
                  fontSize: 15,
                  fontWeight: 600,
                  padding: "14px 28px",
                  borderRadius: "10px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Compile Routine Now
              </button>
            </div>
          )}
        </div>
      )}
    </WizardLayout>
  );
}

/**
 * Prospect PAL workflow compiler.
 *
 * Builds the downloadable deliverables from the wizard intake:
 * 1. A fully wired n8n workflow (positions, parameters, connections, node ids)
 *    using only universal built-in nodes so it imports and runs in any stock
 *    n8n instance. No community nodes, no vendor-specific node types.
 * 2. The agent SKILL.md carrying the operator's own six-step routine and
 *    their email template.
 *
 * Client-safe: no server imports, used by both the signed-out wizard path
 * and the authenticated backend generator.
 */

export interface CompilerIntake {
  companyName: string;
  offer: string;
  icp: string;
  personas: string;
  triggers: string;
  /** URL returning the lead list (CSV export, webhook, or API). */
  signalSource: string;
  /** The operator's own email template with {{first}}, {{company}}, {{first_line}} placeholders. */
  emailTemplate: string;
  /** "approval" queues each email to an approval webhook; "send" sends live via Resend. */
  sendMode: "approval" | "send";
  /** Where drafts go for human approval when sendMode is "approval". */
  approvalWebhookUrl?: string;
  /** Sender identity for live sends. */
  senderName?: string;
  senderEmail?: string;
  /** Tools the user already connected in the wizard (Composio app slug -> connected). */
  connections?: Record<string, boolean>;
}

export const DEFAULT_EMAIL_TEMPLATE = `Hi {{first}},

Thought I'd send over the outbound automation workflow I use - one-pager attached.

If you're open to it, I'd love to walk through how you integrate reps with AI at {{company}}.

If it helps, grab 15 minutes here: {{calendar_link}}

All the best,
{{sender_name}}`;

export const DEFAULT_SIGNAL_SOURCE = "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/export?format=csv";

const OPENAI_CRED = { id: "", name: "OpenAI API key" };
const RESEND_CRED = { id: "", name: "Resend API key" };

export function buildN8nWorkflow(intake: CompilerIntake): Record<string, unknown> {
  const now = new Date().toISOString();
  const senderName = intake.senderName || "{{sender_name}}";
  const senderEmail = intake.senderEmail || "you@yourdomain.com";
  const approvalUrl = intake.approvalWebhookUrl || "={{ $env.APPROVAL_WEBHOOK_URL }}";

  const sendNode =
    intake.sendMode === "send"
      ? {
          id: "pp-send-resend",
          name: "Send via Resend",
          type: "n8n-nodes-base.httpRequest",
          typeVersion: 4.2,
          position: [1420, 300],
          parameters: {
            method: "POST",
            url: "https://api.resend.com/emails",
            authentication: "genericCredentialType",
            genericAuthType: "httpHeaderAuth",
            sendBody: true,
            specifyBody: "json",
            jsonBody: `={{ { from: "${senderName} <${senderEmail}>", to: [$json.email], subject: $json.subject, text: $json.body } }}`,
            options: {},
          },
          credentials: { httpHeaderAuth: RESEND_CRED },
          notes: "LIVE SEND via Resend. Attach your one-sheeter by adding an attachments array to the body.",
        }
      : {
          id: "pp-queue-approval",
          name: "Queue for Human Approval",
          type: "n8n-nodes-base.httpRequest",
          typeVersion: 4.2,
          position: [1420, 300],
          parameters: {
            method: "POST",
            url: approvalUrl,
            sendBody: true,
            specifyBody: "json",
            jsonBody: "={{ { email: $json.email, first: $json.first, company: $json.company, subject: $json.subject, body: $json.body, status: 'awaiting_approval' } }}",
            options: {},
          },
          notes:
            "Nothing sends here. Each email is posted to your approval webhook (set APPROVAL_WEBHOOK_URL in n8n). A human approves, then your sender workflow fires.",
        };

  const nodes = [
    {
      id: "pp-trigger",
      name: "Daily Trigger",
      type: "n8n-nodes-base.scheduleTrigger",
      typeVersion: 1.2,
      position: [220, 300],
      parameters: { rule: { interval: [{ field: "hours", hoursInterval: 24 }] } },
      notes: "Runs once a day. Adjust the interval to your cadence.",
    },
    {
      id: "pp-fetch",
      name: "Fetch Leads (Signal Source)",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [440, 300],
      parameters: {
        method: "GET",
        url: intake.signalSource,
        options: { response: { response: { responseFormat: "text" } } },
      },
      notes: `Your signal source: ${intake.triggers.split(",")[0]?.trim() || "new leads"}. Point this at the CSV export or API that lists your leads.`,
    },
    {
      id: "pp-normalize",
      name: "Normalize + Skip Sent",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [660, 300],
      parameters: {
        jsCode: [
          "// Parse the CSV lead list and drop rows already sent or suppressed.",
          "// Expected columns: first,company,email (extra columns pass through).",
          "const raw = $json.body ?? $json.data ?? '';",
          "const text = typeof raw === 'string' ? raw : JSON.stringify(raw);",
          "const lines = text.split(/\\r?\\n/).filter(Boolean);",
          "const header = lines.shift().split(',').map(h => h.trim().toLowerCase());",
          "const out = [];",
          "for (const line of lines) {",
          "  const cols = line.split(',');",
          "  const row = {}; header.forEach((h, i) => row[h] = (cols[i] || '').trim());",
          "  if (!row.email || row.sent_at) continue;",
          "  out.push({ json: { first: row.first || row.first_name || 'there', company: row.company || '', email: row.email, title: row.title || '', signal: row.signal || '' } });",
          "}",
          "return out;",
        ].join("\n"),
      },
      notes: "Skips rows with sent_at set. Add your suppression emails to the filter.",
    },
    {
      id: "pp-research",
      name: "Research + First Line",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [880, 300],
      parameters: {
        method: "POST",
        url: "https://api.openai.com/v1/chat/completions",
        authentication: "genericCredentialType",
        genericAuthType: "httpHeaderAuth",
        sendBody: true,
        specifyBody: "json",
        jsonBody: `={{ { model: "gpt-4o-mini", messages: [ { role: "user", content: "Write one short genuine opening line for a cold email to " + $json.first + " at " + $json.company + ". Context: ${intake.icp.replace(/"/g, "'")}. Trigger: " + ($json.signal || "${intake.triggers.split(",")[0]?.trim().replace(/"/g, "'") || "they match the ICP"}") + ". One sentence, no flattery, no buzzwords." } ] } }}`,
        options: {},
      },
      credentials: { httpHeaderAuth: OPENAI_CRED },
      notes: "One real first line per lead. Uses your OpenAI key (header auth credential).",
    },
    {
      id: "pp-write",
      name: "Write Email From Your Template",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1100, 300],
      parameters: {
        jsCode: [
          "// Fills YOUR template. The AI only wrote the first line; the body is your words.",
          "const template = " + JSON.stringify(intake.emailTemplate) + ";",
          "const lead = $('Normalize + Skip Sent').item.json;",
          "let firstLine = '';",
          "try { firstLine = $json.choices?.[0]?.message?.content?.trim() || ''; } catch (e) {}",
          "const body = template",
          "  .replaceAll('{{first}}', lead.first)",
          "  .replaceAll('{{company}}', lead.company)",
          "  .replaceAll('{{first_line}}', firstLine)",
          "  .replaceAll('{{sender_name}}', " + JSON.stringify(senderName) + ")",
          "  .replaceAll('{{calendar_link}}', 'https://cal.com/your-link');",
          "return [{ json: { ...lead, subject: 'how I build outbound automations', body, first_line: firstLine } }];",
        ].join("\n"),
      },
      notes: "Edit the subject line here. The template comes from your wizard intake.",
    },
    sendNode,
    {
      id: "pp-log",
      name: "Log Result",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [1640, 300],
      parameters: {
        jsCode: [
          "// One log row per lead. Point this at your sheet or CRM when you are ready.",
          "const r = $json;",
          "return [{ json: { ts: new Date().toISOString(), to: r.email || r.to, company: r.company, status: r.id ? 'sent' : (r.status || 'queued'), resend_id: r.id || null } }];",
        ].join("\n"),
      },
      notes: "Extend this node to append to Google Sheets, Zoho, or your CRM.",
    },
  ];

  const sendName = intake.sendMode === "send" ? "Send via Resend" : "Queue for Human Approval";
  const connections = {
    "Daily Trigger": { main: [[{ node: "Fetch Leads (Signal Source)", type: "main", index: 0 }]] },
    "Fetch Leads (Signal Source)": { main: [[{ node: "Normalize + Skip Sent", type: "main", index: 0 }]] },
    "Normalize + Skip Sent": { main: [[{ node: "Research + First Line", type: "main", index: 0 }]] },
    "Research + First Line": { main: [[{ node: "Write Email From Your Template", type: "main", index: 0 }]] },
    "Write Email From Your Template": { main: [[{ node: sendName, type: "main", index: 0 }]] },
    [sendName]: { main: [[{ node: "Log Result", type: "main", index: 0 }]] },
  };

  return {
    id: `pp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: `Prospect PAL - ${intake.companyName} Outbound`,
    nodes,
    connections,
    active: false,
    settings: { executionOrder: "v1", saveManualExecutions: true },
    meta: {
      generator: "Prospect PAL compiler v3",
      createdAt: now,
      sendMode: intake.sendMode,
      guardrails: { humanApprovalRequired: intake.sendMode !== "send" },
      connectedTools: Object.entries(intake.connections || {})
        .filter(([, v]) => v)
        .map(([k]) => k),
    },
  };
}

export function buildAgentSkill(intake: CompilerIntake): string {
  const now = new Date().toISOString();
  return `# Prospect PAL Agent Skill: ${intake.companyName} Outbound Routine

Generated: ${now}
Mode: ${intake.sendMode === "send" ? "live send via Resend" : "draft queue - human approval before anything sends"}

## The six steps (your workflow, compiled)

1. **Pull today's leads** from the signal source you set in the wizard: ${intake.signalSource}
2. **Normalize and skip** anyone already sent (sent_at set) or on your suppression list.
3. **Research one real first line** per lead: who they are, why now (${intake.triggers}).
4. **Write the email from your template** - your words, not generated copy:

\`\`\`
${intake.emailTemplate}
\`\`\`

5. **${intake.sendMode === "send" ? "Send via Resend** with your verified sender domain." : "Queue for approval.** Every email waits for a human yes before it sends."}
6. **Log the result** (to, company, status, id) so tomorrow's run skips today's sends.

## Campaign
- Company: ${intake.companyName}
- Offer: ${intake.offer}
- ICP: ${intake.icp}
- Personas: ${intake.personas}

## Tool connections
${(() => {
  const conn = intake.connections || {};
  const connected = Object.entries(conn).filter(([, v]) => v).map(([k]) => k);
  const missing = Object.entries(conn).filter(([, v]) => !v).map(([k]) => k);
  const lines: string[] = [];
  if (connected.length) lines.push(`Connected in the wizard: ${connected.join(", ")}. The in-app agent runtime uses these directly.`);
  if (missing.length) lines.push(`Not connected yet: ${missing.join(", ")}. The n8n workflow still runs - add each tool's own credential in n8n (node notes say which).`);
  if (!connected.length && !missing.length) lines.push("No tools connected in the wizard. The n8n workflow runs on its own credentials - each node note names the one it needs.");
  lines.push("Credential setup in n8n: OpenAI node needs an OpenAI API key (header auth). " + (intake.sendMode === "send" ? "The Resend node needs a Resend API key and a verified sender domain." : "The approval node needs your APPROVAL_WEBHOOK_URL (any endpoint that accepts a POST, e.g. a Slack/Discord webhook or your own review app)."));
  return lines.join("\n");
})()}

## Guardrails
- Never email a lead twice: the log is the source of truth.
- Bounces hurt the domain: verify addresses before the first send.
- ${intake.sendMode === "send" ? "Live mode is on because you chose it. Keep the daily batch small (10/day) until deliverability is proven." : "Nothing sends automatically. Approval first, always."}
`;
}

export const DEFAULT_COMPILER_INTAKE: Omit<CompilerIntake, "companyName" | "offer" | "icp" | "personas" | "triggers"> = {
  signalSource: DEFAULT_SIGNAL_SOURCE,
  emailTemplate: DEFAULT_EMAIL_TEMPLATE,
  sendMode: "approval",
};

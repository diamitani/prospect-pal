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
 * Selections change the emitted JSON (compiler honesty):
 * - CRM (HubSpot / Twenty / Salesforce / Pipedrive / Attio) emits a real
 *   dedupe-check httpRequest node with that CRM's API shape, followed by a
 *   code node that drops leads already in the CRM.
 * - Apollo as data tool (or trigger) emits an Apollo people-search node.
 * - Sequencer (Smartlead / Instantly / HubSpot sequences / Lemlist) emits a
 *   real enroll node AFTER a human approval gate (n8n Wait node resumed by
 *   webhook). Nothing enrolls before a human approves.
 * - No sequencer + sendMode "send" emits a Resend send node, also AFTER the
 *   same human approval gate. There is no ungated live-send path: every
 *   send/enroll node is preceded by the gate, for every caller.
 * - LLM provider (Anthropic / OpenAI / OpenRouter / Gemini) emits that
 *   provider's URL, model and credential placeholder in the AI node.
 *
 * Client-safe: no server imports, used by both the signed-out wizard path
 * and the authenticated backend generator. No secrets are ever embedded;
 * credentials are named placeholders the operator creates in their n8n.
 */

export type CompilerCrm = "hubspot" | "twenty" | "salesforce" | "pipedrive" | "attio" | "none";
export type CompilerSequencer = "smartlead" | "instantly" | "hubspot_seq" | "lemlist" | "none";
export type CompilerLlmProvider = "anthropic" | "openai" | "openrouter" | "gemini";

export interface CompilerIntake {
  companyName: string;
  offer: string;
  icp: string;
  personas: string;
  triggers: string;
  /** The pain the offer solves, in the operator's words. */
  pain?: string;
  /** Product name, when distinct from the offer sentence. */
  product?: string;
  /** URL returning the lead list (CSV export, webhook, or API). */
  signalSource: string;
  /** The operator's own email template with {{first}}, {{company}}, {{first_line}} placeholders. */
  emailTemplate: string;
  /**
   * "approval" queues each email to an approval webhook; "send" sends via
   * Resend ONLY after the Human Approval Gate is resumed by a human (never
   * ungated). Ignored when a sequencer is selected (enroll always waits for
   * approval too).
   */
  sendMode: "approval" | "send";
  /** Where drafts go for human approval when sendMode is "approval". */
  approvalWebhookUrl?: string;
  /** Sender identity for live sends. */
  senderName?: string;
  senderEmail?: string;
  /** Tools the user already connected in the wizard (Composio app slug -> connected). */
  connections?: Record<string, boolean>;
  /** CRM dedupe shield selection. Omit/"none" = no CRM node. */
  crm?: CompilerCrm;
  /** Sequencer selection. Omit/"none" = approval-queue node, or approval-gated Resend send node when sendMode is "send". */
  sequencer?: CompilerSequencer;
  /** Data tool selection; "apollo" emits an Apollo people-search node. */
  dataTool?: string;
  /** Trigger selection; "apollo_search" also emits the Apollo node. */
  trigger?: string;
  /** LLM provider for the research/first-line node. Default "openai". */
  llmProvider?: CompilerLlmProvider;
  /** Override the provider's default model. */
  llmModel?: string;
  /** Draft-only: the sequencer enroll node (or Resend send node) is emitted disabled. */
  draftOnly?: boolean;
}

export const DEFAULT_EMAIL_TEMPLATE = `Hi {{first}},

Thought I'd send over the outbound automation workflow I use - one-pager attached.

If you're open to it, I'd love to walk through how you integrate reps with AI at {{company}}.

If it helps, grab 15 minutes here: {{calendar_link}}

All the best,
{{sender_name}}`;

export const DEFAULT_SIGNAL_SOURCE = "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/export?format=csv";

export const LLM_PROVIDER_DEFAULTS: Record<
  CompilerLlmProvider,
  { label: string; url: string; model: string; credentialName: string }
> = {
  anthropic: {
    label: "Anthropic",
    url: "https://api.anthropic.com/v1/messages",
    model: "claude-3-5-sonnet-latest",
    credentialName: "Anthropic API key (x-api-key header)",
  },
  openai: {
    label: "OpenAI",
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    credentialName: "OpenAI API key (Bearer header)",
  },
  openrouter: {
    label: "OpenRouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    model: "anthropic/claude-3.5-sonnet",
    credentialName: "OpenRouter API key (Bearer header)",
  },
  gemini: {
    label: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent",
    model: "gemini-1.5-pro",
    credentialName: "Gemini API key (x-goog-api-key header)",
  },
};

const cred = (name: string) => ({ id: "", name });

type N8nNode = Record<string, unknown> & { name: string; position: [number, number] };

function httpNode(partial: Record<string, unknown> & { name: string }): N8nNode {
  return {
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: [0, 300],
    ...partial,
  } as N8nNode;
}

function codeNode(id: string, name: string, jsCode: string, notes: string): N8nNode {
  return {
    id,
    name,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position: [0, 300],
    parameters: { jsCode },
    notes,
  };
}

/** CRM dedupe-check node with the selected CRM's real search API shape. */
function crmDedupeNode(crm: Exclude<CompilerCrm, "none">, emailExpr = "$json.email"): N8nNode {
  switch (crm) {
    case "hubspot":
      return httpNode({
        id: "pp-crm-dedupe-hubspot",
        name: "HubSpot Dedupe Check",
        parameters: {
          method: "POST",
          url: "https://api.hubapi.com/crm/v3/objects/contacts/search",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody:
            `={{ { filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: ${emailExpr} }] }], properties: ['email', 'firstname', 'lastname', 'company', 'lifecyclestage'], limit: 1 } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("HubSpot private app token (Bearer header)") },
        notes:
          "Searches HubSpot contacts by email before any outreach. Create a HubSpot private app with crm.objects.contacts.read and add its token as a Header Auth credential (Authorization: Bearer <token>). Leads already in HubSpot are dropped by the next node.",
      });
    case "twenty":
      return httpNode({
        id: "pp-crm-dedupe-twenty",
        name: "Twenty Dedupe Check",
        parameters: {
          method: "POST",
          url: "={{ $env.TWENTY_BASE_URL + '/graphql' }}",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody:
            `={{ { query: 'query Dedupe($email: String!) { people(filter: { emails: { primaryEmail: { eq: $email } } }) { edges { node { id name { firstName lastName } emails { primaryEmail } } } } }', variables: { email: ${emailExpr} } } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Twenty API key (Bearer header)") },
        notes:
          "Searches your Twenty instance for a person with this email (GraphQL people query). Set TWENTY_BASE_URL in n8n to your instance URL (e.g. https://crm.yourdomain.com) and add your Twenty API key as a Header Auth credential (Authorization: Bearer <key>). Matches are dropped by the next node.",
      });
    case "salesforce":
      return httpNode({
        id: "pp-crm-dedupe-salesforce",
        name: "Salesforce Dedupe Check",
        parameters: {
          method: "GET",
          url: `={{ $env.SALESFORCE_INSTANCE_URL + '/services/data/v59.0/query?q=' + encodeURIComponent("SELECT Id, Email, AccountId FROM Contact WHERE Email = '" + String(${emailExpr}).replace(/'/g, "\\\\'") + "' LIMIT 1") }}`,
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Salesforce OAuth access token (Bearer header)") },
        notes:
          "SOQL contact lookup by email. Set SALESFORCE_INSTANCE_URL in n8n (e.g. https://yourorg.my.salesforce.com) and add a Salesforce OAuth access token as a Header Auth credential (Authorization: Bearer <token>). Matches are dropped by the next node.",
      });
    case "pipedrive":
      return httpNode({
        id: "pp-crm-dedupe-pipedrive",
        name: "Pipedrive Dedupe Check",
        parameters: {
          method: "GET",
          url: `=https://api.pipedrive.com/v1/persons/search?term={{ encodeURIComponent(${emailExpr}) }}&fields=email&exact_match=true`,
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Pipedrive API token (x-api-token header)") },
        notes:
          "Searches Pipedrive persons by exact email. Add your Pipedrive API token as a Header Auth credential (x-api-token: <token>). Matches are dropped by the next node.",
      });
    case "attio":
      return httpNode({
        id: "pp-crm-dedupe-attio",
        name: "Attio Dedupe Check",
        parameters: {
          method: "POST",
          url: "https://api.attio.com/v2/objects/people/records/query",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody:
            `={{ { filter: { email_addresses: { $contains: ${emailExpr} } }, limit: 1 } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Attio API key (Bearer header)") },
        notes:
          "Queries Attio people by email address. Add your Attio API key as a Header Auth credential (Authorization: Bearer <key>). Matches are dropped by the next node.",
      });
  }
}

/** Code node that drops the lead when the CRM dedupe response has a match. */
function crmDropNode(crm: Exclude<CompilerCrm, "none">): N8nNode {
  const label = { hubspot: "HubSpot", twenty: "Twenty", salesforce: "Salesforce", pipedrive: "Pipedrive", attio: "Attio" }[crm];
  const matchExpr = {
    hubspot: "(r.results || []).length > 0",
    twenty: "((r.data && r.data.people && r.data.people.edges) || []).length > 0",
    salesforce: "(r.records || []).length > 0",
    pipedrive: "!!(r.data && r.data.items && r.data.items.length > 0)",
    attio: "(r.data || []).length > 0",
  }[crm];
  return codeNode(
    "pp-crm-drop",
    `Drop If Already in ${label}`,
    [
      `// Dedupe shield: if ${label} already has this contact, stop here.`,
      "// Returning [] ends this lead's branch; new leads continue with their fields restored.",
      "const r = $json || {};",
      `const alreadyInCrm = ${matchExpr};`,
      "if (alreadyInCrm) return [];",
      "const lead = $('Normalize + Skip Sent').item.json;",
      `return [{ json: { ...lead, crm_dedupe: 'clear:${crm}' } }];`,
    ].join("\n"),
    `Collision guard: existing ${label} contacts never get a cold touch from this workflow.`
  );
}

function apolloNode(intake: CompilerIntake): N8nNode {
  const titles = intake.personas.split(",").map((p) => p.trim()).filter(Boolean);
  return httpNode({
    id: "pp-apollo-search",
    name: "Apollo People Search",
    parameters: {
      method: "POST",
      url: "https://api.apollo.io/api/v1/mixed_people/search",
      authentication: "genericCredentialType",
      genericAuthType: "httpHeaderAuth",
      sendBody: true,
      specifyBody: "json",
      jsonBody: `={{ { person_titles: ${JSON.stringify(titles)}, q_organization_domains_list: [String($json.email || '').split('@')[1] || ''], contact_email_status: ['verified'], page: 1, per_page: 5 } }}`,
      options: {},
    },
    credentials: { httpHeaderAuth: cred("Apollo API key (x-api-key header)") },
    notes:
      "Apollo people search for your personas at the lead's company domain, verified emails only. Add your Apollo API key as a Header Auth credential (x-api-key: <key>). Titles come from your wizard personas.",
  });
}

/** Human approval gate: pauses execution until a human resumes via webhook. */
function approvalGateNode(): N8nNode {
  return {
    id: "pp-approval-gate",
    name: "Human Approval Gate",
    type: "n8n-nodes-base.wait",
    typeVersion: 1.1,
    position: [0, 300],
    parameters: {
      resume: "webhook",
      options: { webhookSuffix: "prospect-pal-approval", responseData: "allEntries" },
    },
    notes:
      "HARD GATE: execution pauses here. Nothing enrolls or sends until a human reviews the draft and calls this node's resume webhook URL (shown in the execution view / $execution.resumeUrl). Approve = POST the resume URL; reject = do nothing and the lead never enrolls.",
  };
}

function sequencerEnrollNode(sequencer: Exclude<CompilerSequencer, "none">, draftOnly: boolean): N8nNode {
  const lead = "$('Write Email From Your Template').item.json";
  const base = draftOnly ? { disabled: true } : {};
  switch (sequencer) {
    case "smartlead":
      return httpNode({
        ...base,
        id: "pp-enroll-smartlead",
        name: "Enroll in Smartlead",
        parameters: {
          method: "POST",
          url: "=https://server.smartlead.ai/api/v1/campaigns/{{ $env.SMARTLEAD_CAMPAIGN_ID }}/leads?api_key={{ $env.SMARTLEAD_API_KEY }}",
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={{ { lead_list: [{ first_name: ${lead}.first, email: ${lead}.email, company_name: ${lead}.company, custom_fields: { first_line: ${lead}.first_line || '', subject: ${lead}.subject, body: ${lead}.body } }], settings: { ignore_global_block_list: false, ignore_unsubscribe_list: false, ignore_community_bounce_list: false, ignore_duplicate_leads_in_other_campaign: true } } }}`,
          options: {},
        },
        notes:
          "Runs ONLY after the Human Approval Gate is resumed. Set SMARTLEAD_API_KEY and SMARTLEAD_CAMPAIGN_ID in n8n env. Duplicate leads in other campaigns are ignored by Smartlead.",
      });
    case "instantly":
      return httpNode({
        ...base,
        id: "pp-enroll-instantly",
        name: "Enroll in Instantly",
        parameters: {
          method: "POST",
          url: "https://api.instantly.ai/api/v2/leads",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={{ { campaign: $env.INSTANTLY_CAMPAIGN_ID, email: ${lead}.email, first_name: ${lead}.first, company_name: ${lead}.company, custom_variables: { first_line: ${lead}.first_line || '', subject: ${lead}.subject, body: ${lead}.body }, skip_if_in_workspace: true, skip_if_in_campaign: true } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Instantly API key (Bearer header)") },
        notes:
          "Runs ONLY after the Human Approval Gate is resumed. Set INSTANTLY_CAMPAIGN_ID in n8n env and add your Instantly API key as a Header Auth credential (Authorization: Bearer <key>). Leads already in the workspace/campaign are skipped.",
      });
    case "hubspot_seq":
      return httpNode({
        ...base,
        id: "pp-enroll-hubspot-seq",
        name: "Enroll in HubSpot Sequence",
        parameters: {
          method: "POST",
          url: "https://api.hubapi.com/automation/v4/sequences/enrollments",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={{ { sequenceId: $env.HUBSPOT_SEQUENCE_ID, contactId: ${lead}.hubspot_contact_id || '', senderEmail: $env.HUBSPOT_SENDER_EMAIL } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("HubSpot private app token (Bearer header)") },
        notes:
          "Runs ONLY after the Human Approval Gate is resumed. Set HUBSPOT_SEQUENCE_ID and HUBSPOT_SENDER_EMAIL in n8n env; the lead needs hubspot_contact_id from your HubSpot dedupe/upsert step.",
      });
    case "lemlist":
      return httpNode({
        ...base,
        id: "pp-enroll-lemlist",
        name: "Enroll in Lemlist",
        parameters: {
          method: "POST",
          url: "=https://api.lemlist.com/api/campaigns/{{ $env.LEMLIST_CAMPAIGN_ID }}/leads/{{ encodeURIComponent($('Write Email From Your Template').item.json.email) }}",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={{ { firstName: ${lead}.first, companyName: ${lead}.company, firstLine: ${lead}.first_line || '' } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Lemlist API key (Basic auth header)") },
        notes:
          "Runs ONLY after the Human Approval Gate is resumed. Set LEMLIST_CAMPAIGN_ID in n8n env and add your Lemlist API key as a Header Auth credential (Authorization: Basic <base64 of :apiKey>).",
      });
  }
}

function llmNode(intake: CompilerIntake, leadExpr = "$json"): N8nNode {
  const provider = intake.llmProvider ?? "openai";
  const spec = LLM_PROVIDER_DEFAULTS[provider];
  const model = intake.llmModel || spec.model;
  const promptParts = [
    `"Write one short genuine opening line for a cold email to " + ${leadExpr}.first + " at " + ${leadExpr}.company + "."`,
    `" Persona: ${intake.personas.replace(/"/g, "'")}."`,
    intake.pain ? `" Their pain: ${intake.pain.replace(/"/g, "'")}."` : "",
    `" Context: ${intake.icp.replace(/"/g, "'")}. Trigger: " + (${leadExpr}.signal || "${(intake.triggers.split(",")[0]?.trim() || "they match the ICP").replace(/"/g, "'")}") + ". One sentence, no flattery, no buzzwords."`,
  ].filter(Boolean);
  const prompt = promptParts.join(" + ");

  const common = {
    id: "pp-research",
    name: `Research + First Line (${spec.label})`,
    authentication: "genericCredentialType",
    genericAuthType: "httpHeaderAuth",
  };
  const credentials = { httpHeaderAuth: cred(spec.credentialName) };
  const notes = `One real first line per lead via ${spec.label} (${model}). Add your ${spec.label} key as a Header Auth credential named "${spec.credentialName}".`;

  const parameters: Record<string, unknown> =
    provider === "anthropic"
      ? {
          method: "POST",
          url: spec.url,
          authentication: common.authentication,
          genericAuthType: common.genericAuthType,
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "anthropic-version", value: "2023-06-01" },
              { name: "content-type", value: "application/json" },
            ],
          },
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={{ { model: ${JSON.stringify(model)}, max_tokens: 200, messages: [ { role: "user", content: ${prompt} } ] } }}`,
          options: {},
        }
      : provider === "gemini"
        ? {
            method: "POST",
            url: intake.llmModel
              ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
              : spec.url,
            authentication: common.authentication,
            genericAuthType: common.genericAuthType,
            sendBody: true,
            specifyBody: "json",
            jsonBody: `={{ { contents: [ { parts: [ { text: ${prompt} } ] } ] } }}`,
            options: {},
          }
        : {
            // openai + openrouter share the chat-completions shape
            method: "POST",
            url: spec.url,
            authentication: common.authentication,
            genericAuthType: common.genericAuthType,
            sendBody: true,
            specifyBody: "json",
            jsonBody: `={{ { model: ${JSON.stringify(model)}, messages: [ { role: "user", content: ${prompt} } ] } }}`,
            options: {},
          };

  return httpNode({ id: common.id, name: common.name, parameters, credentials, notes });
}

export function buildN8nWorkflow(intake: CompilerIntake): Record<string, unknown> {
  const now = new Date().toISOString();
  const senderName = intake.senderName || "{{sender_name}}";
  const senderEmail = intake.senderEmail || "you@yourdomain.com";
  const approvalUrl = intake.approvalWebhookUrl || "={{ $env.APPROVAL_WEBHOOK_URL }}";
  const crm = intake.crm && intake.crm !== "none" ? intake.crm : null;
  const sequencer = intake.sequencer && intake.sequencer !== "none" ? intake.sequencer : null;
  const useApollo = intake.dataTool === "apollo" || intake.trigger === "apollo_search";
  const llmProvider = intake.llmProvider ?? "openai";
  const llmModel = intake.llmModel || LLM_PROVIDER_DEFAULTS[llmProvider].model;

  const chain: N8nNode[] = [
    {
      id: "pp-trigger",
      name: "Daily Trigger",
      type: "n8n-nodes-base.scheduleTrigger",
      typeVersion: 1.2,
      position: [0, 300],
      parameters: { rule: { interval: [{ field: "hours", hoursInterval: 24 }] } },
      notes: "Runs once a day. Adjust the interval to your cadence.",
    },
    httpNode({
      id: "pp-fetch",
      name: "Fetch Leads (Signal Source)",
      parameters: {
        method: "GET",
        url: intake.signalSource,
        options: { response: { response: { responseFormat: "text" } } },
      },
      notes: `Your signal source: ${intake.triggers.split(",")[0]?.trim() || "new leads"}. Point this at the CSV export or API that lists your leads.`,
    }),
    codeNode(
      "pp-normalize",
      "Normalize + Skip Sent",
      [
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
      "Skips rows with sent_at set. Add your suppression emails to the filter."
    ),
  ];

  if (useApollo) chain.push(apolloNode(intake));
  if (crm) {
    chain.push(crmDedupeNode(crm, useApollo ? "$('Normalize + Skip Sent').item.json.email" : "$json.email"));
    chain.push(crmDropNode(crm));
  }

  chain.push(llmNode(intake, useApollo && !crm ? "$('Normalize + Skip Sent').item.json" : "$json"));
  const researchName = chain[chain.length - 1].name;

  chain.push(
    codeNode(
      "pp-write",
      "Write Email From Your Template",
      [
        "// Fills YOUR template. The AI only wrote the first line; the body is your words.",
        "const template = " + JSON.stringify(intake.emailTemplate) + ";",
        "const lead = $('Normalize + Skip Sent').item.json;",
        "let firstLine = '';",
        "try {",
        "  firstLine = ($json.choices?.[0]?.message?.content",
        "    || $json.content?.[0]?.text",
        "    || $json.candidates?.[0]?.content?.parts?.[0]?.text",
        "    || '').trim();",
        "} catch (e) {}",
        "const body = template",
        "  .replaceAll('{{first}}', lead.first)",
        "  .replaceAll('{{company}}', lead.company)",
        "  .replaceAll('{{first_line}}', firstLine)",
        "  .replaceAll('{{sender_name}}', " + JSON.stringify(senderName) + ")",
        "  .replaceAll('{{calendar_link}}', 'https://cal.com/your-link');",
        "return [{ json: { ...lead, subject: 'how I build outbound automations', body, first_line: firstLine } }];",
      ].join("\n"),
      "Edit the subject line here. The template comes from your wizard intake."
    )
  );

  if (sequencer) {
    // Enroll is ALWAYS behind the approval gate, whatever sendMode says.
    chain.push(approvalGateNode());
    chain.push(sequencerEnrollNode(sequencer, !!intake.draftOnly));
  } else if (intake.sendMode === "send") {
    // Send is ALWAYS behind the approval gate too, sequencer or not: there
    // is no ungated live-send path for any caller.
    chain.push(approvalGateNode());
    const lead = "$('Write Email From Your Template').item.json";
    chain.push(
      httpNode({
        ...(intake.draftOnly ? { disabled: true } : {}),
        id: "pp-send-resend",
        name: "Send via Resend",
        parameters: {
          method: "POST",
          url: "https://api.resend.com/emails",
          authentication: "genericCredentialType",
          genericAuthType: "httpHeaderAuth",
          sendBody: true,
          specifyBody: "json",
          // Lead fields come from the Write node: after the Wait gate,
          // $json is the resume-webhook payload, not the lead.
          jsonBody: `={{ { from: "${senderName} <${senderEmail}>", to: [${lead}.email], subject: ${lead}.subject, text: ${lead}.body } }}`,
          options: {},
        },
        credentials: { httpHeaderAuth: cred("Resend API key") },
        notes:
          "Runs ONLY after the Human Approval Gate is resumed by a human. Attach your one-sheeter by adding an attachments array to the body.",
      })
    );
  } else {
    chain.push(
      httpNode({
        id: "pp-queue-approval",
        name: "Queue for Human Approval",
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
      })
    );
  }

  chain.push(
    codeNode(
      "pp-log",
      "Log Result",
      [
        "// One log row per lead. Point this at your sheet or CRM when you are ready.",
        "const lead = $('Write Email From Your Template').item.json;",
        "const r = $json || {};",
        "return [{ json: { ts: new Date().toISOString(), to: lead.email, company: lead.company, status: r.id ? 'sent_or_enrolled' : (r.status || 'queued'), provider_id: r.id || null } }];",
      ].join("\n"),
      "Extend this node to append to Google Sheets, Zoho, or your CRM."
    )
  );

  // Positions + linear connections from the chain order.
  chain.forEach((node, i) => {
    node.position = [220 + i * 220, 300];
  });
  const connections: Record<string, { main: Array<Array<{ node: string; type: string; index: number }>> }> = {};
  for (let i = 0; i < chain.length - 1; i++) {
    connections[chain[i].name] = {
      main: [[{ node: chain[i + 1].name, type: "main", index: 0 }]],
    };
  }

  return {
    id: `pp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name: `Prospect PAL - ${intake.companyName} Outbound`,
    nodes: chain,
    connections,
    active: false,
    settings: { executionOrder: "v1", saveManualExecutions: true },
    meta: {
      generator: "Prospect PAL compiler v4",
      createdAt: now,
      sendMode: sequencer
        ? "approval_then_enroll"
        : intake.sendMode === "send"
          ? "approval_then_send"
          : intake.sendMode,
      selections: {
        crm: crm ?? "none",
        sequencer: sequencer ?? "none",
        dataTool: intake.dataTool ?? (useApollo ? "apollo" : "none"),
        llmProvider,
        llmModel,
        researchNode: researchName,
      },
      guardrails: {
        humanApprovalRequired: true,
        approvalBeforeEnroll: !!sequencer,
        approvalBeforeSend: !sequencer && intake.sendMode === "send",
        draftOnly: !!intake.draftOnly,
      },
      connectedTools: Object.entries(intake.connections || {})
        .filter(([, v]) => v)
        .map(([k]) => k),
    },
  };
}

export function buildAgentSkill(intake: CompilerIntake): string {
  const now = new Date().toISOString();
  const crm = intake.crm && intake.crm !== "none" ? intake.crm : null;
  const sequencer = intake.sequencer && intake.sequencer !== "none" ? intake.sequencer : null;
  const useApollo = intake.dataTool === "apollo" || intake.trigger === "apollo_search";
  const llmProvider = intake.llmProvider ?? "openai";
  const llmSpec = LLM_PROVIDER_DEFAULTS[llmProvider];
  const llmModel = intake.llmModel || llmSpec.model;
  const mode = sequencer
    ? `draft queue - human approval gate before ${sequencer} enrollment`
    : intake.sendMode === "send"
      ? "human approval gate before send via Resend"
      : "draft queue - human approval before anything sends";

  const steps: string[] = [
    `1. **Pull today's leads** from the signal source you set in the wizard: ${intake.signalSource}`,
    `2. **Normalize and skip** anyone already sent (sent_at set) or on your suppression list.`,
  ];
  if (useApollo) steps.push(`${steps.length + 1}. **Apollo people search** for ${intake.personas} at each lead's domain (verified emails only).`);
  if (crm) steps.push(`${steps.length + 1}. **${crm} dedupe check** by email; drop anyone already in the CRM.`);
  steps.push(
    `${steps.length + 1}. **Research one real first line** per lead via ${llmSpec.label} (${llmModel}): who they are, why now (${intake.triggers}).`,
    `${steps.length + 2}. **Write the email from your template** - your words, not generated copy:\n\n\`\`\`\n${intake.emailTemplate}\n\`\`\``
  );
  if (sequencer) {
    steps.push(
      `${steps.length + 1}. **Human Approval Gate.** Execution pauses; a human reviews and resumes the webhook. Nothing enrolls before that.`,
      `${steps.length + 2}. **Enroll in ${sequencer}**${intake.draftOnly ? " (node ships DISABLED in draft-only mode - enable it yourself when ready)" : ""} with the approved draft.`
    );
  } else if (intake.sendMode === "send") {
    steps.push(
      `${steps.length + 1}. **Human Approval Gate.** Execution pauses; a human reviews and resumes the webhook. Nothing sends before that.`,
      `${steps.length + 2}. **Send via Resend**${intake.draftOnly ? " (node ships DISABLED in draft-only mode - enable it yourself when ready)" : ""} with your verified sender domain, using the approved draft.`
    );
  } else {
    steps.push(
      `${steps.length + 1}. **Queue for approval.** Every email waits for a human yes before it sends.`
    );
  }
  steps.push(`${steps.length + 1}. **Log the result** (to, company, status, id) so tomorrow's run skips today's sends.`);

  const credentialLines: string[] = [
    `${llmSpec.label} node needs a Header Auth credential named "${llmSpec.credentialName}".`,
  ];
  if (useApollo) credentialLines.push(`Apollo node needs a Header Auth credential named "Apollo API key (x-api-key header)".`);
  if (crm === "hubspot" || sequencer === "hubspot_seq")
    credentialLines.push(`HubSpot nodes need a Header Auth credential named "HubSpot private app token (Bearer header)".`);
  if (crm === "twenty")
    credentialLines.push(`Twenty node needs TWENTY_BASE_URL env + a Header Auth credential named "Twenty API key (Bearer header)".`);
  if (crm === "salesforce")
    credentialLines.push(`Salesforce node needs SALESFORCE_INSTANCE_URL env + a Header Auth credential named "Salesforce OAuth access token (Bearer header)".`);
  if (crm === "pipedrive")
    credentialLines.push(`Pipedrive node needs a Header Auth credential named "Pipedrive API token (x-api-token header)".`);
  if (crm === "attio")
    credentialLines.push(`Attio node needs a Header Auth credential named "Attio API key (Bearer header)".`);
  if (sequencer === "smartlead") credentialLines.push(`Smartlead enroll needs SMARTLEAD_API_KEY + SMARTLEAD_CAMPAIGN_ID env vars.`);
  if (sequencer === "instantly")
    credentialLines.push(`Instantly enroll needs INSTANTLY_CAMPAIGN_ID env + a Header Auth credential named "Instantly API key (Bearer header)".`);
  if (sequencer === "lemlist")
    credentialLines.push(`Lemlist enroll needs LEMLIST_CAMPAIGN_ID env + a Header Auth credential named "Lemlist API key (Basic auth header)".`);
  if (!sequencer && intake.sendMode === "send")
    credentialLines.push(`The Resend node needs a Resend API key and a verified sender domain.`);
  if (!sequencer && intake.sendMode !== "send")
    credentialLines.push(`The approval node needs your APPROVAL_WEBHOOK_URL (any endpoint that accepts a POST, e.g. a Slack/Discord webhook or your own review app).`);

  return `# Prospect PAL Agent Skill: ${intake.companyName} Outbound Routine

Generated: ${now}
Mode: ${mode}

## The steps (your workflow, compiled)

${steps.join("\n")}

## Campaign
- Company: ${intake.companyName}
- Offer: ${intake.offer}${intake.product ? `\n- Product: ${intake.product}` : ""}${intake.pain ? `\n- Pain it solves: ${intake.pain}` : ""}
- ICP: ${intake.icp}
- Personas: ${intake.personas}
- Selections: CRM=${crm ?? "none"}, sequencer=${sequencer ?? "none"}, data=${useApollo ? "apollo" : intake.dataTool ?? "none"}, LLM=${llmProvider} (${llmModel})

## Tool connections
${(() => {
  const conn = intake.connections || {};
  const connected = Object.entries(conn).filter(([, v]) => v).map(([k]) => k);
  const missing = Object.entries(conn).filter(([, v]) => !v).map(([k]) => k);
  const lines: string[] = [];
  if (connected.length) lines.push(`Connected in the wizard: ${connected.join(", ")}. The in-app agent runtime uses these directly.`);
  if (missing.length) lines.push(`Not connected yet: ${missing.join(", ")}. The n8n workflow still runs - add each tool's own credential in n8n (node notes say which).`);
  if (!connected.length && !missing.length) lines.push("No tools connected in the wizard. The n8n workflow runs on its own credentials - each node note names the one it needs.");
  lines.push("Credential setup in n8n: " + credentialLines.join(" "));
  return lines.join("\n");
})()}

## Guardrails
- Never email a lead twice: the log is the source of truth.
- Bounces hurt the domain: verify addresses before the first send.
- ${sequencer ? `Nothing enrolls in ${sequencer} before a human resumes the Human Approval Gate.` : intake.sendMode === "send" ? "Nothing sends via Resend before a human resumes the Human Approval Gate. Keep the daily batch small (10/day) until deliverability is proven." : "Nothing sends automatically. Approval first, always."}
`;
}

export const DEFAULT_COMPILER_INTAKE: Omit<CompilerIntake, "companyName" | "offer" | "icp" | "personas" | "triggers"> = {
  signalSource: DEFAULT_SIGNAL_SOURCE,
  emailTemplate: DEFAULT_EMAIL_TEMPLATE,
  sendMode: "approval",
};

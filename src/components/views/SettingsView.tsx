"use client";

import { useState, useEffect, useCallback } from "react";

// ─── Types ────────────────────────────────────────────────────────────────────
interface AppStatus {
  appId:     string;
  connected: boolean;
  accountId: string | null;
}

type ProviderId =
  | "n8n" | "anthropic" | "openai" | "openrouter"
  | "hubspot" | "twenty" | "composio";

interface ConnectionMeta {
  provider:     ProviderId;
  instanceUrl:  string | null;
  status:       "untested" | "ok" | "error";
  lastTestedAt: string | null;
  hasSecret:    boolean;
}

interface ProviderCard {
  id:               ProviderId;
  name:             string;
  emoji:            string;
  desc:             string;
  color:            string;
  needsInstanceUrl: boolean;
  instanceUrlLabel?: string;
  instanceUrlPlaceholder?: string;
  instanceUrlHint?: string;
  secretLabel:      string;
  secretPlaceholder: string;
  secretHint:       string;
}

const CONNECTION_CARDS: ProviderCard[] = [
  {
    id: "n8n", name: "n8n Instance", emoji: "⚡", color: "#ff6d5a",
    desc: "Push generated workflows directly into your n8n canvas",
    needsInstanceUrl: true,
    instanceUrlLabel: "n8n Instance URL",
    instanceUrlPlaceholder: "https://myinstance.app.n8n.cloud",
    instanceUrlHint: "Cloud: https://yourname.app.n8n.cloud · Self-hosted: your public https URL",
    secretLabel: "n8n API Key",
    secretPlaceholder: "n8n_api_...",
    secretHint: "In n8n: Settings → API → Create API key",
  },
  {
    id: "twenty", name: "Twenty CRM", emoji: "🎯", color: "#111827",
    desc: "Sync leads to your Twenty workspace",
    needsInstanceUrl: true,
    instanceUrlLabel: "Twenty Instance URL (optional)",
    instanceUrlPlaceholder: "https://api.twenty.com",
    instanceUrlHint: "Leave blank for Twenty Cloud; self-hosted: your public https URL",
    secretLabel: "Twenty API Key",
    secretPlaceholder: "eyJ...",
    secretHint: "In Twenty: Settings → Developers → API keys",
  },
  {
    id: "hubspot", name: "HubSpot", emoji: "🔶", color: "#FF7A59",
    desc: "CRM sync & deduplication with a private-app token",
    needsInstanceUrl: false,
    secretLabel: "HubSpot Private App Token",
    secretPlaceholder: "pat-...",
    secretHint: "In HubSpot: Settings → Integrations → Private Apps",
  },
  {
    id: "composio", name: "Composio", emoji: "🔗", color: "#2033A2",
    desc: "Your own Composio API key for BYOK tool connections",
    needsInstanceUrl: false,
    secretLabel: "Composio API Key",
    secretPlaceholder: "ak_...",
    secretHint: "From your Composio dashboard → API keys",
  },
];

const LLM_PROVIDERS: { id: ProviderId; name: string; placeholder: string; hint: string }[] = [
  { id: "anthropic",  name: "Anthropic",  placeholder: "sk-ant-...", hint: "console.anthropic.com → API keys" },
  { id: "openai",     name: "OpenAI",     placeholder: "sk-...",     hint: "platform.openai.com → API keys" },
  { id: "openrouter", name: "OpenRouter", placeholder: "sk-or-...",  hint: "openrouter.ai → Keys" },
];

const APPS = [
  { id: "apollo",     name: "Apollo",     emoji: "🏺", desc: "Lead discovery & contact search",   category: "Lead Source",    color: "#3B82F6" },
  { id: "hunter",     name: "Hunter",     emoji: "🎯", desc: "Domain email search & verification", category: "Lead Source",    color: "#FF5722" },
  { id: "twenty",     name: "Twenty CRM", emoji: "🎯", desc: "Open-source CRM sync & leads",      category: "CRM",            color: "#111827" },
  { id: "hubspot",    name: "HubSpot",    emoji: "🔶", desc: "CRM sync & deduplication",          category: "CRM",            color: "#FF7A59" },
  { id: "salesforce", name: "Salesforce", emoji: "☁️", desc: "Enterprise CRM integration",        category: "CRM",            color: "#00A1E0" },
  { id: "slack",      name: "Slack",      emoji: "💬", desc: "Approval gate & daily summaries",   category: "Notifications",  color: "#4ADE80" },
  { id: "gmail",      name: "Gmail",      emoji: "📧", desc: "Email sending fallback",            category: "Sequencer",      color: "#EA4335" },
  { id: "linkedin",   name: "LinkedIn",   emoji: "💼", desc: "Professional network prospecting",  category: "Lead Source",    color: "#0077B5" },
];

type VaultState = "loading" | "ready" | "setup" | "unauth" | "error";
interface FormState { instanceUrl: string; secret: string }
interface CardMessage { kind: "ok" | "error" | "info"; text: string }

const EMPTY_FORM: FormState = { instanceUrl: "", secret: "" };

// ─── Main Component ────────────────────────────────────────────────────────────
export default function SettingsView() {
  const [statuses,       setStatuses]       = useState<AppStatus[]>([]);
  const [composioReady,  setComposioReady]  = useState<boolean | null>(null); // null = loading
  const [connecting,     setConnecting]     = useState<string | null>(null);  // appId being connected

  // Connections vault state
  const [vaultState,     setVaultState]     = useState<VaultState>("loading");
  const [vaultMessage,   setVaultMessage]   = useState("");
  const [connections,    setConnections]    = useState<Partial<Record<ProviderId, ConnectionMeta>>>({});
  const [forms,          setForms]          = useState<Partial<Record<ProviderId, FormState>>>({});
  const [busy,           setBusy]           = useState<string | null>(null); // `${provider}:${action}`
  const [messages,       setMessages]       = useState<Partial<Record<ProviderId, CardMessage>>>({});
  const [llmProvider,    setLlmProvider]    = useState<ProviderId>("anthropic");
  const [legacyN8n,      setLegacyN8n]      = useState(false);

  const formFor = (id: ProviderId): FormState => forms[id] ?? EMPTY_FORM;
  const setForm = (id: ProviderId, patch: Partial<FormState>) =>
    setForms((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_FORM), ...patch } }));
  const setMessage = (id: ProviderId, message: CardMessage | null) =>
    setMessages((prev) => ({ ...prev, [id]: message ?? undefined }));

  // ── Load Composio connection statuses ─────────────────────────────────────
  const loadStatuses = useCallback(async () => {
    try {
      const res  = await fetch("/api/composio/status");
      const data = await res.json() as { configured: boolean; statuses: AppStatus[] };
      setComposioReady(data.configured);
      setStatuses(data.statuses || []);
    } catch {
      setComposioReady(false);
      setStatuses(APPS.map((a) => ({ appId: a.id, connected: false, accountId: null })));
    }
  }, []);

  // ── Load vault connections (metadata only; secrets are write-only) ────────
  const loadConnections = useCallback(async () => {
    try {
      const res  = await fetch("/api/connections");
      const data = await res.json() as {
        configured?: boolean;
        connections?: ConnectionMeta[];
        error?: string;
      };
      if (res.status === 503) {
        setVaultState("setup");
        setVaultMessage(data.error || "Connections vault is not configured on the server.");
        return;
      }
      if (res.status === 401) {
        setVaultState("unauth");
        setVaultMessage("Sign in to save connections to your account.");
        return;
      }
      if (!res.ok) {
        setVaultState("error");
        setVaultMessage(data.error || "Could not load connections.");
        return;
      }
      const byProvider: Partial<Record<ProviderId, ConnectionMeta>> = {};
      for (const c of data.connections || []) byProvider[c.provider] = c;
      setConnections(byProvider);
      setVaultState("ready");
      // Prefill instance URLs from the server (never secrets).
      setForms((prev) => {
        const next = { ...prev };
        for (const c of data.connections || []) {
          if (c.instanceUrl) {
            next[c.provider] = { ...(next[c.provider] ?? EMPTY_FORM), instanceUrl: c.instanceUrl };
          }
        }
        // One-time migration: a browser-stored n8n key from the old
        // localStorage flow is prefilled (not persisted) so the user can
        // save it into the vault; the localStorage copy is removed on save.
        if (!byProvider.n8n) {
          const legacyUrl = localStorage.getItem("ppal_n8n_url") || "";
          const legacyKey = localStorage.getItem("ppal_n8n_key") || "";
          if (legacyUrl || legacyKey) {
            next.n8n = { instanceUrl: legacyUrl, secret: legacyKey };
            setLegacyN8n(true);
          }
        }
        return next;
      });
    } catch {
      setVaultState("error");
      setVaultMessage("Could not reach the connections service.");
    }
  }, []);

  useEffect(() => {
    loadStatuses();
    loadConnections();
  }, [loadStatuses, loadConnections]);

  // ── Listen for OAuth popup callback ────────────────────────────────────────
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.type === "composio_callback") {
        setConnecting(null);
        if (e.data.success) loadStatuses(); // refresh statuses
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [loadStatuses]);

  // ── Connect via Composio OAuth ─────────────────────────────────────────────
  const connectApp = async (appId: string) => {
    setConnecting(appId);
    try {
      const res  = await fetch("/api/composio/connect", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ appId }),
      });
      const data = await res.json() as { redirectUrl?: string; error?: string };
      if (data.error) { alert(data.error); setConnecting(null); return; }
      if (data.redirectUrl) {
        const w = 600, h = 700;
        const left = window.screen.width  / 2 - w / 2;
        const top  = window.screen.height / 2 - h / 2;
        window.open(
          data.redirectUrl,
          `composio_oauth_${appId}`,
          `width=${w},height=${h},left=${left},top=${top},toolbar=no,menubar=no`
        );
      }
    } catch {
      alert("Connection failed — please try again");
      setConnecting(null);
    }
  };

  // ── Vault actions ──────────────────────────────────────────────────────────
  const saveConnection = async (card: ProviderCard) => {
    const form = formFor(card.id);
    setBusy(`${card.id}:save`); setMessage(card.id, null);
    try {
      const res = await fetch("/api/connections", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          provider:    card.id,
          instanceUrl: card.needsInstanceUrl ? form.instanceUrl.trim() || null : undefined,
          secret:      form.secret.trim() || undefined,
        }),
      });
      const data = await res.json() as { connection?: ConnectionMeta; error?: string };
      if (!res.ok) {
        setMessage(card.id, { kind: "error", text: data.error || "Save failed." });
        return;
      }
      if (card.id === "n8n" && legacyN8n) {
        localStorage.removeItem("ppal_n8n_url");
        localStorage.removeItem("ppal_n8n_key");
        setLegacyN8n(false);
      }
      setForm(card.id, { secret: "" });
      setMessage(card.id, { kind: "ok", text: "Saved — secret encrypted server-side. Test the connection to verify it." });
      await loadConnections();
    } catch {
      setMessage(card.id, { kind: "error", text: "Network error while saving." });
    } finally {
      setBusy(null);
    }
  };

  const testConnection = async (card: ProviderCard) => {
    const form = formFor(card.id);
    setBusy(`${card.id}:test`); setMessage(card.id, null);
    try {
      const res = await fetch("/api/connections/test", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          provider:    card.id,
          // Typed credentials test unsaved; otherwise the saved row is tested.
          instanceUrl: form.secret.trim() && card.needsInstanceUrl
            ? form.instanceUrl.trim() || null
            : undefined,
          secret:      form.secret.trim() || undefined,
        }),
      });
      const data = await res.json() as { ok?: boolean; implemented?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setMessage(card.id, { kind: "error", text: data.error || "Test failed." });
        return;
      }
      setMessage(card.id, {
        kind: data.ok ? "ok" : data.implemented === false ? "info" : "error",
        text: data.message || (data.ok ? "Connected." : "Connection failed."),
      });
      if (!form.secret.trim()) await loadConnections(); // refresh saved status
    } catch {
      setMessage(card.id, { kind: "error", text: "Network error while testing." });
    } finally {
      setBusy(null);
    }
  };

  const removeConnection = async (card: ProviderCard) => {
    setBusy(`${card.id}:remove`); setMessage(card.id, null);
    try {
      const res = await fetch("/api/connections", {
        method:  "DELETE",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ provider: card.id }),
      });
      const data = await res.json() as { error?: string };
      if (!res.ok) {
        setMessage(card.id, { kind: "error", text: data.error || "Remove failed." });
        return;
      }
      setForm(card.id, { instanceUrl: "", secret: "" });
      setMessage(card.id, { kind: "info", text: "Connection removed." });
      await loadConnections();
    } catch {
      setMessage(card.id, { kind: "error", text: "Network error while removing." });
    } finally {
      setBusy(null);
    }
  };

  const statusFor = (id: string) => statuses.find((s) => s.appId === id);
  const vaultReady = vaultState === "ready";

  const renderConnectionCard = (card: ProviderCard) => {
    const meta    = connections[card.id];
    const form    = formFor(card.id);
    const message = messages[card.id];
    const saving  = busy === `${card.id}:save`;
    const testing = busy === `${card.id}:test`;
    const removing = busy === `${card.id}:remove`;
    const anyBusy = busy !== null;
    const canSave = vaultReady && !anyBusy &&
      (form.secret.trim().length > 0 || !!meta) &&
      (!card.needsInstanceUrl || card.id === "twenty" || form.instanceUrl.trim().length > 0);
    const canTest = vaultReady && !anyBusy &&
      (form.secret.trim().length > 0 || !!meta) &&
      (!card.needsInstanceUrl || card.id === "twenty" || form.instanceUrl.trim().length > 0 || !!meta?.instanceUrl);

    const badge = !meta
      ? { text: "Not connected", color: "#9CA3AF", bg: "#f4f3ef", border: "#eceae4" }
      : meta.status === "ok"
      ? { text: "✓ Connected", color: "#2033A2", bg: "#f0f9f0", border: "#bce3bc" }
      : meta.status === "error"
      ? { text: "✗ Test failed", color: "#dc2626", bg: "#fef2f2", border: "#fca5a5" }
      : { text: "Saved — untested", color: "#92400e", bg: "#fffbeb", border: "#fde68a" };

    const inputStyle: React.CSSProperties = {
      width: "100%", padding: "10px 14px", fontSize: 13,
      border: "1.5px solid #e5e5e0", borderRadius: 8,
      outline: "none", fontFamily: "monospace", color: "#111",
      boxSizing: "border-box", background: vaultReady ? "white" : "#fafaf8",
    };

    return (
      <div key={card.id} style={{
        background: "white", border: `1px solid ${meta?.status === "ok" ? "#bce3bc" : "#eceae4"}`,
        borderRadius: 14, padding: "22px 24px",
        boxShadow: "0 1px 3px rgba(0,0,0,0.05)", marginBottom: 12,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: card.color + "18", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>{card.emoji}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#111" }}>{card.name}</div>
            <div style={{ fontSize: 12, color: "#6B7280" }}>{card.desc}</div>
          </div>
          <span style={{
            fontSize: 11, fontWeight: 700, color: badge.color,
            background: badge.bg, padding: "3px 10px", borderRadius: 100,
            border: `1px solid ${badge.border}`, whiteSpace: "nowrap",
          }}>{badge.text}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {card.needsInstanceUrl && (
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 6 }}>
                {card.instanceUrlLabel}
              </label>
              <input
                type="url"
                value={form.instanceUrl}
                disabled={!vaultReady}
                onChange={(e) => setForm(card.id, { instanceUrl: e.target.value })}
                placeholder={card.instanceUrlPlaceholder}
                style={inputStyle}
                onFocus={(e) => e.target.style.borderColor = "#2033A2"}
                onBlur={(e)  => e.target.style.borderColor = "#e5e5e0"}
              />
              <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>{card.instanceUrlHint}</div>
            </div>
          )}

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 6 }}>
              {card.secretLabel}
            </label>
            <input
              type="password"
              autoComplete="off"
              value={form.secret}
              disabled={!vaultReady}
              onChange={(e) => setForm(card.id, { secret: e.target.value })}
              placeholder={meta ? "•••••••• (saved — enter to replace)" : card.secretPlaceholder}
              style={inputStyle}
              onFocus={(e) => e.target.style.borderColor = "#2033A2"}
              onBlur={(e)  => e.target.style.borderColor = "#e5e5e0"}
            />
            <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>
              {card.secretHint}
              {meta?.lastTestedAt && ` · Last tested ${new Date(meta.lastTestedAt).toLocaleString()}`}
            </div>
          </div>

          {card.id === "n8n" && legacyN8n && (
            <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#92400e" }}>
              Found an n8n key stored in this browser by the old Settings page. It is prefilled above —
              click Save to move it into your encrypted vault; the browser copy is then deleted.
            </div>
          )}

          {message && (
            <div style={{
              background: message.kind === "ok" ? "#f0f9f0" : message.kind === "error" ? "#fef2f2" : "#fafaf8",
              border: `1px solid ${message.kind === "ok" ? "#bce3bc" : message.kind === "error" ? "#fca5a5" : "#eceae4"}`,
              borderRadius: 8, padding: "10px 14px", fontSize: 12,
              color: message.kind === "ok" ? "#2033A2" : message.kind === "error" ? "#dc2626" : "#6B7280",
            }}>
              {message.kind === "ok" ? "✓ " : message.kind === "error" ? "✗ " : ""}{message.text}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button
              onClick={() => testConnection(card)}
              disabled={!canTest}
              style={{
                padding: "9px 18px", fontSize: 13, fontWeight: 600,
                color: "#2033A2", background: "white",
                border: "1.5px solid #2033A2", borderRadius: 8,
                cursor: canTest ? "pointer" : "not-allowed",
                fontFamily: "inherit", opacity: canTest ? 1 : 0.4,
              }}
            >
              {testing ? "Testing..." : form.secret.trim() ? "Test Connection" : "Test Saved Connection"}
            </button>
            <button
              onClick={() => saveConnection(card)}
              disabled={!canSave}
              style={{
                padding: "9px 18px", fontSize: 13, fontWeight: 700,
                color: "white", background: "#2033A2",
                border: "none", borderRadius: 8,
                cursor: canSave ? "pointer" : "not-allowed",
                fontFamily: "inherit", opacity: canSave ? 1 : 0.4,
              }}
            >
              {saving ? "Saving..." : "Save"}
            </button>
            {meta && (
              <button
                onClick={() => removeConnection(card)}
                disabled={!vaultReady || anyBusy}
                style={{
                  padding: "9px 18px", fontSize: 13, fontWeight: 600,
                  color: "#dc2626", background: "white",
                  border: "1.5px solid #fca5a5", borderRadius: 8,
                  cursor: vaultReady && !anyBusy ? "pointer" : "not-allowed",
                  fontFamily: "inherit", opacity: vaultReady && !anyBusy ? 1 : 0.4,
                  marginLeft: "auto",
                }}
              >
                {removing ? "Removing..." : "Remove"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const llmCard: ProviderCard = (() => {
    const llm = LLM_PROVIDERS.find((p) => p.id === llmProvider) ?? LLM_PROVIDERS[0];
    return {
      id: llm.id, name: "LLM Provider (BYOK)", emoji: "🧠", color: "#7C3AED",
      desc: "Bring your own model key — used for generation on your account",
      needsInstanceUrl: false,
      secretLabel: `${llm.name} API Key`,
      secretPlaceholder: llm.placeholder,
      secretHint: llm.hint,
    };
  })();

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ overflowY: "auto", height: "100%", padding: "32px", maxWidth: 860, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, color: "#111", letterSpacing: "-0.4px", margin: "0 0 4px" }}>
          Integrations
        </h1>
        <p style={{ fontSize: 14, color: "#6B7280", margin: 0 }}>
          Connect your own instances and API keys, or connect tools via Composio OAuth.
        </p>
      </div>

      {/* Connections (vault) */}
      <section style={{ marginBottom: 32 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#9CA3AF", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 14 }}>
          Connections — Your Instances &amp; API Keys
        </div>

        {vaultState !== "ready" && (
          <div style={{
            background: vaultState === "loading" ? "#fafaf8" : "#fffbeb",
            border: `1px solid ${vaultState === "loading" ? "#eceae4" : "#fde68a"}`,
            borderRadius: 12, padding: "14px 18px", marginBottom: 16,
            display: "flex", alignItems: "center", gap: 12,
          }}>
            <span style={{ fontSize: 20 }}>{vaultState === "loading" ? "⏳" : "⚙️"}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#111" }}>
                {vaultState === "loading" ? "Loading connections..."
                  : vaultState === "setup" ? "Connections vault not set up on the server"
                  : vaultState === "unauth" ? "Sign in to manage connections"
                  : "Connections unavailable"}
              </div>
              {vaultState !== "loading" && (
                <div style={{ fontSize: 12, color: "#6B7280", marginTop: 2 }}>{vaultMessage}</div>
              )}
            </div>
          </div>
        )}

        {CONNECTION_CARDS.map((card) => renderConnectionCard(card))}

        {/* LLM provider picker + card */}
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {LLM_PROVIDERS.map((p) => (
            <button
              key={p.id}
              onClick={() => setLlmProvider(p.id)}
              style={{
                padding: "7px 14px", fontSize: 12, fontWeight: 700,
                borderRadius: 100, fontFamily: "inherit", cursor: "pointer",
                border: `1.5px solid ${llmProvider === p.id ? "#2033A2" : "#e5e5e0"}`,
                background: llmProvider === p.id ? "#2033A2" : "white",
                color: llmProvider === p.id ? "white" : "#374151",
              }}
            >
              {p.name}{connections[p.id] ? " ✓" : ""}
            </button>
          ))}
        </div>
        {renderConnectionCard(llmCard)}
      </section>

      {/* Composio status banner */}
      <div style={{
        background: composioReady ? "#f0f9f0" : "#fffbeb",
        border: `1px solid ${composioReady ? "#bce3bc" : "#fde68a"}`,
        borderRadius: 12, padding: "14px 18px", marginBottom: 28,
        display: "flex", alignItems: "center", gap: 12,
      }}>
        <span style={{ fontSize: 20 }}>{composioReady ? "🔗" : composioReady === null ? "⏳" : "⚙️"}</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#111" }}>
            {composioReady === null ? "Checking Composio..." :
             composioReady ? "Composio OAuth Active" :
             "Composio Not Configured"}
          </div>
          <div style={{ fontSize: 12, color: "#6B7280", marginTop: 2 }}>
            {composioReady
              ? "OAuth-managed connections — your credentials are never stored on our servers"
              : "Add COMPOSIO_API_KEY to your environment to enable one-click OAuth connections"}
          </div>
        </div>
        {composioReady && (
          <span style={{
            fontSize: 11, fontWeight: 700, color: "#2033A2",
            background: "#dcf0dc", padding: "3px 10px", borderRadius: 100,
          }}>● Active</span>
        )}
      </div>

      {/* Tool Integrations */}
      <section style={{ marginBottom: 32 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#9CA3AF", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 14 }}>
          Tool Connections
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {APPS.map((app) => {
            const status   = statusFor(app.id);
            const isConnected  = status?.connected ?? false;
            const isConnecting = connecting === app.id;

            return (
              <div key={app.id} style={{
                background: "white", border: `1px solid ${isConnected ? "#bce3bc" : "#eceae4"}`,
                borderRadius: 14, padding: "18px 20px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                transition: "border-color 0.2s",
              }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{
                      width: 38, height: 38, borderRadius: 10,
                      background: app.color + "18",
                      display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20,
                    }}>{app.emoji}</div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#111" }}>{app.name}</div>
                      <div style={{ fontSize: 11, color: "#9CA3AF" }}>{app.category}</div>
                    </div>
                  </div>
                  {isConnected && (
                    <span style={{
                      fontSize: 11, fontWeight: 700, color: "#2033A2",
                      background: "#f0f9f0", padding: "3px 10px", borderRadius: 100,
                      border: "1px solid #bce3bc",
                    }}>✓ Connected</span>
                  )}
                </div>

                <div style={{ fontSize: 12, color: "#6B7280", marginBottom: 14 }}>{app.desc}</div>

                <button
                  onClick={() => isConnected ? null : connectApp(app.id)}
                  disabled={isConnecting || !composioReady || isConnected}
                  style={{
                    width: "100%", padding: "9px", fontSize: 13, fontWeight: 700,
                    borderRadius: 8, border: "none", cursor: (isConnecting || isConnected) ? "default" : "pointer",
                    background: isConnected ? "#f4f3ef" : isConnecting ? "#2A41C9" : "#2033A2",
                    color: isConnected ? "#9CA3AF" : "white",
                    fontFamily: "inherit",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                    transition: "background 0.2s",
                  }}
                >
                  {isConnecting
                    ? <><Spinner /> Connecting...</>
                    : isConnected
                    ? "✓ Connected"
                    : composioReady
                    ? `Connect ${app.name} →`
                    : "Set up Composio first"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Security note */}
      <div style={{
        background: "#fafaf8", border: "1px solid #eceae4",
        borderRadius: 12, padding: "14px 18px",
      }}>
        <p style={{ fontSize: 12, color: "#9CA3AF", margin: 0 }}>
          🔒 <strong style={{ color: "#6B7280" }}>Security:</strong> API keys you save under Connections are
          encrypted (AES-256-GCM) and stored server-side against your account — they are write-only here and
          never shown again or stored in your browser. OAuth tokens are managed by Composio and never stored
          on Prospect PAL servers.
        </p>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <span style={{
      width: 13, height: 13,
      border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "white",
      borderRadius: "50%", display: "inline-block",
      animation: "spin 0.7s linear infinite",
    }} />
  );
}

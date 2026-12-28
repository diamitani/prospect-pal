"use client";

import { useState, useCallback } from "react";
import { Button, Badge, Icon } from "@/components/ds";
import {
  Play,
  Save,
  Download,
  ZoomIn,
  ZoomOut,
  Workflow,
  Sparkles,
  ShieldCheck,
  Send,
  Database,
  Search,
  Scale,
  CheckCircle2,
  X,
  Lock,
} from "lucide-react";
import { WorkflowCanvas, NodeEditPanel, type N8nNodeData } from "@/components/canvas";
import type { N8nNode } from "@/lib/workflow-generator";

interface CanvasViewProps {
  projectId?: string | null;
  projectName?: string | null;
}

const NINE_NODES: N8nNode[] = [
  { id: "1", label: "Intake & Cron", type: "n8n-nodes-base.cron", category: "trigger", icon: "⏰", color: "#FF9500", subtitle: "Trigger source" },
  { id: "2", label: "Data Normalizer", type: "n8n-nodes-base.set", category: "logic", icon: "🧹", color: "#6B7280", subtitle: "Schema transform" },
  { id: "3", label: "CRM Dedupe Shield", type: "n8n-nodes-base.hubspot", category: "crm", icon: "🛡️", color: "#FF7A59", subtitle: "Deal protection" },
  { id: "4", label: "Contact Reveal", type: "n8n-nodes-base.apollo", category: "enrichment", icon: "🔍", color: "#8B5CF6", subtitle: "Data enrichment" },
  { id: "5", label: "AI Research & PAS", type: "n8n-nodes-base.openai", category: "ai", icon: "🤖", color: "#7C3AED", subtitle: "Email copy" },
  { id: "6", label: "Approval Switch", type: "n8n-nodes-base.switch", category: "logic", icon: "⚖️", color: "#6B7280", subtitle: "Human gate" },
  { id: "7", label: "CRM Contact Create", type: "n8n-nodes-base.hubspot", category: "crm", icon: "💾", color: "#FF7A59", subtitle: "Lead sync" },
  { id: "8", label: "Sequence Enrollment", type: "n8n-nodes-base.smartlead", category: "sequencer", icon: "📬", color: "#06B6D4", subtitle: "Outreach start" },
  { id: "9", label: "Review Alert", type: "n8n-nodes-base.slack", category: "messaging", icon: "💬", color: "#4ADE80", subtitle: "Slack notify" },
];

const CONNECTIONS: [string, string][] = [
  ["1", "2"], ["2", "3"], ["3", "4"], ["4", "5"], ["5", "6"], ["6", "7"], ["7", "8"], ["6", "9"],
];

export default function CanvasView({ projectId, projectName }: CanvasViewProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<N8nNode[]>(NINE_NODES);
  const [zoom, setZoom] = useState(100);
  const [targetPlatform, setTargetPlatform] = useState<"n8n" | "make" | "gumloop">("n8n");
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [needsConnection, setNeedsConnection] = useState(false);
  const [deployResult, setDeployResult] = useState<{
    workflowUrl?: string;
    workflowId?: string;
    nodeCount?: number;
    name?: string;
  } | null>(null);

  const selectedNode = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) : null;

  const handleNodeSelect = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
  }, []);

  const handleNodeUpdate = useCallback((nodeId: string, data: Partial<N8nNodeData>) => {
    setNodes((prev) =>
      prev.map((node) =>
        node.id === nodeId
          ? { ...node, label: data.label ?? node.label, subtitle: data.subtitle ?? node.subtitle }
          : node
      )
    );
  }, []);

  const handleExportJSON = () => {
    const payload = {
      name: `${projectName || "Prospect PAL Engine"} (${targetPlatform.toUpperCase()})`,
      platform: targetPlatform,
      generated_at: new Date().toISOString(),
      nodes: nodes.map((n) => ({
        id: n.id,
        name: n.label,
        type: n.type,
        category: n.category,
        subtitle: n.subtitle,
      })),
      connections: CONNECTIONS,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prospect-pal-${targetPlatform}-workflow.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const openDeployModal = () => {
    setDeployError(null);
    setNeedsSignIn(false);
    setNeedsConnection(false);
    setDeployResult(null);
    setIsDeployModalOpen(true);
  };

  /**
   * Push this canvas to the signed-in user's own n8n instance via the
   * server-side connections vault (same flow as DeployModal): the instance
   * URL + API key come from Settings → Connections and are never entered,
   * seen, or stored in this browser. No simulated success — the result
   * shown is exactly what POST /api/n8n/push returns.
   */
  const handleExecuteDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeployError(null);
    setNeedsSignIn(false);
    setNeedsConnection(false);
    setDeployResult(null);

    if (targetPlatform !== "n8n") {
      setDeployError(
        `Direct deploy is only available for n8n. Switch the target platform to n8n, or use Export JSON to import into ${targetPlatform === "make" ? "Make.com" : "Gumloop"} manually.`
      );
      return;
    }

    const workflowName = projectName || "Prospect PAL Engine";
    const nameById = new Map(nodes.map((n) => [n.id, n.label]));
    const connections: Record<
      string,
      { main: Array<Array<{ node: string; type: string; index: number }>> }
    > = {};
    for (const [fromId, toId] of CONNECTIONS) {
      const from = nameById.get(fromId);
      const to = nameById.get(toId);
      if (!from || !to) continue;
      connections[from] ??= { main: [[]] };
      connections[from].main[0].push({ node: to, type: "main", index: 0 });
    }
    const workflowJson = {
      name: workflowName,
      nodes: nodes.map((n, i) => ({
        id: n.id,
        name: n.label,
        type: n.type,
        typeVersion: 1,
        position: [220 + i * 220, 300],
        parameters: {},
        notes: n.subtitle,
      })),
      connections,
      settings: { executionOrder: "v1" },
    };

    setIsDeploying(true);
    try {
      const res = await fetch("/api/n8n/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowJson, workflowName }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        workflowId?: string;
        workflowUrl?: string;
        nodeCount?: number;
        name?: string;
        message?: string;
        error?: string;
      };

      if (res.status === 401) {
        setNeedsSignIn(true);
        setDeployError("You need to sign in before deploying to your n8n instance.");
        return;
      }
      if (res.status === 400 || res.status === 503) {
        // 400 = no saved connection (or n8n rejected the workflow);
        // 503 = vault not configured server-side. Both are fixed via
        // Settings → Connections (or an admin setting the vault env),
        // never by typing a key here.
        setNeedsConnection(true);
        setDeployError(
          data.error ||
            "No n8n connection available. Connect your n8n instance in Settings → Connections, then try again."
        );
        return;
      }
      if (!res.ok || data.success === false) {
        setDeployError(data.error || data.message || "Failed to deploy workflow");
        return;
      }
      setDeployResult(data);
    } catch (err) {
      setDeployError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden", background: "var(--surface-page)" }}>
      {/* Canvas Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 20px",
          borderBottom: "1px solid var(--border-hairline)",
          background: "var(--surface-card)",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h2 style={{ fontSize: "var(--text-h4)", fontWeight: 700, margin: 0, color: "var(--text-primary)" }}>
            {projectName || "Outbound Engine Canvas preview"}
          </h2>
          <Badge tone="verified">9-node preview</Badge>

          {/* Target Platform Switcher */}
          <div style={{ display: "flex", gap: 4, background: "var(--surface-sunken)", padding: 3, borderRadius: "var(--radius-md)", marginLeft: 8 }}>
            {(["n8n", "make", "gumloop"] as const).map((p) => (
              <button
                key={p}
                onClick={() => setTargetPlatform(p)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  background: targetPlatform === p ? "var(--cobalt-600)" : "transparent",
                  color: targetPlatform === p ? "white" : "var(--text-secondary)",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  textTransform: "uppercase",
                }}
              >
                {p === "n8n" ? "n8n" : p === "make" ? "Make.com" : "Gumloop"}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Zoom controls */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 8px",
              background: "var(--surface-sunken)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <button
              onClick={() => setZoom(Math.max(50, zoom - 10))}
              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" }}
            >
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: 11, fontFamily: "var(--font-data)", minWidth: 36, textAlign: "center" }}>
              {zoom}%
            </span>
            <button
              onClick={() => setZoom(Math.min(150, zoom + 10))}
              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" }}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          <Button variant="outline" size="sm" icon="Download" onClick={handleExportJSON}>
            Export JSON
          </Button>
          <Button variant="accent" size="sm" icon="Play" onClick={openDeployModal}>
            Deploy to my n8n
          </Button>
        </div>
      </div>

      <div
        role="note"
        style={{
          padding: "8px 20px",
          fontSize: 12,
          color: "var(--text-secondary)",
          background: "var(--surface-sunken)",
          borderBottom: "1px solid var(--border-hairline)",
        }}
      >
        Canvas preview — display only; the deployable artifact is the generated n8n JSON. Editing labels here does not change a deployed workflow.
      </div>

      {/* Main Canvas Area */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden", position: "relative" }}>
        <div style={{ flex: 1, background: "#ffffff", position: "relative" }}>
          <WorkflowCanvas
            nodes={nodes}
            connections={CONNECTIONS}
            selectedNodeId={selectedNodeId}
            onNodeSelect={handleNodeSelect}
          />
        </div>

        {/* Node Edit Panel */}
        {selectedNode && (
          <NodeEditPanel
            node={{
              id: selectedNode.id,
              data: {
                label: selectedNode.label,
                subtitle: selectedNode.subtitle,
                icon: selectedNode.icon,
                category: selectedNode.category,
                type: selectedNode.type,
                config: selectedNode.config,
              },
            }}
            onClose={() => setSelectedNodeId(null)}
            onUpdate={handleNodeUpdate}
          />
        )}
      </div>

      {/* Deploy Modal — vault flow, no credentials in browser */}
      {isDeployModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(16, 27, 45, 0.65)",
            backdropFilter: "blur(6px)",
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "var(--radius-2xl)",
              width: "100%",
              maxWidth: 540,
              padding: 28,
              boxShadow: "var(--shadow-overlay)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>
                  Deploy to your n8n instance
                </h3>
                <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                  Pushes this canvas to the n8n instance you connected in Settings → Connections.
                </p>
              </div>
              <button
                onClick={() => setIsDeployModalOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
              >
                <X size={18} />
              </button>
            </div>

            {deployResult ? (
              <div style={{ textAlign: "center", padding: "28px 0" }}>
                <CheckCircle2 size={48} color="var(--signal-verified)" style={{ margin: "0 auto 12px" }} />
                <h4 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>
                  Workflow created in your n8n instance
                </h4>
                <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-secondary)" }}>
                  {deployResult.nodeCount != null
                    ? `Created ${deployResult.nodeCount} nodes. `
                    : ""}
                  The workflow was created <strong>inactive</strong> — review
                  it, configure its node credentials, and activate it in n8n
                  yourself.
                </p>
                {deployResult.workflowUrl && (
                  <p style={{ margin: "0 0 16px", fontSize: 13 }}>
                    <a href={deployResult.workflowUrl} target="_blank" rel="noreferrer">
                      Open it in your n8n instance
                    </a>
                  </p>
                )}
                <Button variant="accent" size="md" onClick={() => setIsDeployModalOpen(false)}>
                  Done
                </Button>
              </div>
            ) : (
              <form onSubmit={handleExecuteDeploy} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                  Your instance URL and API key stay in the server-side vault
                  (Settings → Connections) — they are never entered or
                  stored in this browser. The workflow is created inactive;
                  review and activate it in n8n yourself.
                </p>

                {deployError && (
                  <div
                    role="alert"
                    style={{
                      padding: 12,
                      borderRadius: "var(--radius-md)",
                      background: "var(--color-danger-subtle, var(--surface-sunken))",
                      color: "var(--color-danger, var(--text-primary))",
                      fontSize: 13,
                    }}
                  >
                    {deployError}
                    {needsSignIn && (
                      <div style={{ marginTop: 8 }}>
                        <a href="/login">Sign in</a>, then come back and deploy again.
                      </div>
                    )}
                    {needsConnection && (
                      <div style={{ marginTop: 8 }}>
                        Open <strong>Settings → Connections</strong>, connect
                        your n8n instance (instance URL + API key with workflow
                        write access), then try again. If the vault itself is
                        not configured, an admin needs to set the server
                        environment first.
                      </div>
                    )}
                  </div>
                )}

                <div
                  style={{
                    padding: 10,
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-sunken)",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 11,
                    color: "var(--text-secondary)",
                  }}
                >
                  <Lock size={14} color="var(--signal-verified)" />
                  <span>Credentials come from the connections vault — nothing to type here.</span>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                  <Button variant="outline" size="md" onClick={() => setIsDeployModalOpen(false)} disabled={isDeploying}>
                    Cancel
                  </Button>
                  <Button variant="accent" size="md" icon="Play" type="submit" disabled={isDeploying}>
                    {isDeploying ? "Pushing..." : "Push to my n8n"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


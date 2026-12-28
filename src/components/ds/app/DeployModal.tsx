"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ds";

export interface DeployResult {
  success?: boolean;
  verified?: boolean;
  workflowId?: string;
  workflowUrl?: string;
  nodeCount?: number;
  name?: string;
  message?: string;
}

interface DeployModalProps {
  workflowJson: unknown;
  workflowName?: string;
  isOpen: boolean;
  onClose: () => void;
  onDeploySuccess: (result: DeployResult) => void;
}

/**
 * Pushes the generated workflow to the signed-in user's own n8n instance.
 * The instance URL + API key come from the server-side connections vault
 * (Settings → Connections) — this component never sees, asks for, or stores
 * n8n credentials. Legacy localStorage copies from the old flow are removed.
 */
export function DeployModal({
  workflowJson,
  workflowName,
  isOpen,
  onClose,
  onDeploySuccess,
}: DeployModalProps) {
  const [isDeploying, setIsDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConnection, setNeedsConnection] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    // One-time cleanup of credentials the old modal kept in localStorage.
    try {
      localStorage.removeItem("n8n_instance_url");
      localStorage.removeItem("n8n_api_key");
    } catch {
      // Storage unavailable (private mode etc.) — nothing to clean up.
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDeploy = async () => {
    if (workflowJson == null) {
      setError("Compile a workflow first — there is no generated n8n JSON to push yet.");
      return;
    }
    setIsDeploying(true);
    setError(null);
    setNeedsConnection(false);
    setNeedsSignIn(false);
    try {
      const res = await fetch("/api/n8n/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowJson, workflowName }),
      });
      const data = (await res.json().catch(() => ({}))) as DeployResult & {
        error?: string;
      };

      if (res.status === 401) {
        setNeedsSignIn(true);
        setError("You need to sign in before deploying to your n8n instance.");
        return;
      }
      if (res.status === 400 || res.status === 503) {
        // 400 = no saved connection (or invalid workflow); 503 = vault not
        // configured server-side. Both are fixed via Settings → Connections
        // (or an admin setting the vault env), never by typing a key here.
        setNeedsConnection(true);
        setError(
          data.error ||
            "No n8n connection available. Connect your n8n instance in Settings → Connections, then try again."
        );
        return;
      }
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.message || "Failed to deploy workflow");
      }
      onDeploySuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
    >
      <div style={{ width: 440 }}>
        <Card>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 20,
            }}
          >
            <h3 style={{ margin: 0, fontSize: "var(--text-h3)" }}>
              Deploy to your n8n instance
            </h3>
            <button
              onClick={onClose}
              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20 }}
            >
              &times;
            </button>
          </div>

          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)", marginBottom: 16 }}>
            Pushes the generated n8n JSON to the instance you connected in
            Settings → Connections. Your instance URL and API key stay in the
            server-side vault — they are never entered or stored in this
            browser. The workflow is created inactive; review and activate it
            in n8n yourself.
          </p>

          {error && (
            <div
              style={{
                marginTop: 16,
                padding: 12,
                backgroundColor: "var(--color-danger-subtle)",
                color: "var(--color-danger)",
                borderRadius: "var(--radius-sm)",
                fontSize: "var(--text-sm)",
              }}
            >
              {error}
              {needsSignIn && (
                <div style={{ marginTop: 8 }}>
                  <a href="/login">Sign in</a>, then come back and deploy again.
                </div>
              )}
              {needsConnection && (
                <div style={{ marginTop: 8 }}>
                  Open <strong>Settings → Connections</strong>, connect your
                  n8n instance (instance URL + API key with workflow write
                  access), then try again. If the vault itself is not
                  configured, an admin needs to set the server environment
                  first.
                </div>
              )}
            </div>
          )}

          <div
            style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 24 }}
          >
            <Button variant="outline" onClick={onClose} disabled={isDeploying}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleDeploy} disabled={isDeploying}>
              {isDeploying ? "Pushing..." : "Push to my n8n"}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

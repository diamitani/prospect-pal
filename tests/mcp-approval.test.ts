import { afterEach, describe, expect, it, vi } from "vitest";
import { handleApproval } from "@/lib/mcp/http";
import { MemoryStore } from "@/lib/mcp/store.memory";

const CONFIGURED_SECRET = "test-approval-secret-not-real";

async function pendingApproval(store: MemoryStore) {
  return store.createApproval({
    userId: "user-1",
    agentSlug: "prospect-outreach",
    toolName: "enroll_outreach",
    input: { route: "sequencer", contacts: [] },
  });
}

function approvalRequest(secretHeader?: string) {
  return new Request("http://localhost/api/approvals/apr_test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(secretHeader ? { "x-approval-secret": secretHeader } : {}),
    },
    body: JSON.stringify({ decision: "approved" }),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("handleApproval fails closed without APPROVAL_SECRET", () => {
  it("returns 503 naming APPROVAL_SECRET and decides nothing when unset", async () => {
    vi.stubEnv("APPROVAL_SECRET", undefined);
    const store = new MemoryStore();
    const approval = await pendingApproval(store);

    // Any guessed/default-looking header must not be accepted.
    for (const guess of [undefined, "guess", "x".repeat(40)]) {
      const res = await handleApproval(approvalRequest(guess), approval.id, {
        store,
      });
      expect(res.status).toBe(503);
      const json = (await res.json()) as { error?: string };
      expect(json.error).toContain("APPROVAL_SECRET");
    }
    expect((await store.getApproval(approval.id))?.status).toBe("pending");
  });

  it("returns 503 for a too-short configured secret", async () => {
    vi.stubEnv("APPROVAL_SECRET", "short");
    const store = new MemoryStore();
    const approval = await pendingApproval(store);
    const res = await handleApproval(approvalRequest("short"), approval.id, {
      store,
    });
    expect(res.status).toBe(503);
    expect((await store.getApproval(approval.id))?.status).toBe("pending");
  });

  it("rejects a wrong secret with 403 and accepts the configured one", async () => {
    vi.stubEnv("APPROVAL_SECRET", CONFIGURED_SECRET);
    const store = new MemoryStore();
    const approval = await pendingApproval(store);

    const wrong = await handleApproval(
      approvalRequest("wrong-secret-value-1234"),
      approval.id,
      { store }
    );
    expect(wrong.status).toBe(403);
    expect((await store.getApproval(approval.id))?.status).toBe("pending");

    const ok = await handleApproval(
      approvalRequest(CONFIGURED_SECRET),
      approval.id,
      { store }
    );
    expect(ok.status).toBe(200);
    expect((await store.getApproval(approval.id))?.status).toBe("approved");
  });
});

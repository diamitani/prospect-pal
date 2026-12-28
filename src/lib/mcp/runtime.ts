import { claudeProviders } from "./claude-provider";
import { stubProviders } from "./steps";
import { MemoryStore } from "./store.memory";
import { createSupabaseStore } from "./store.supabase";
import type { Store } from "./types";

const globalForMcp = globalThis as unknown as {
  __salesgencyMcpStore?: Store;
};

// No demo/public key is seeded. Real sg_live_ keys are looked up by hash in
// the store; signed-in dashboard users without an entitlement get
// demo-labeled stub output via their session (see /api/mcp route).
export const store: Store =
  globalForMcp.__salesgencyMcpStore ??
  (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createSupabaseStore()
    : new MemoryStore());

if (!globalForMcp.__salesgencyMcpStore) {
  globalForMcp.__salesgencyMcpStore = store;
}

export const providers = process.env.ANTHROPIC_API_KEY
  ? claudeProviders()
  : stubProviders;

/** Demo/sample providers for session-authenticated dashboard demo mode. */
export const demoProviders = stubProviders;

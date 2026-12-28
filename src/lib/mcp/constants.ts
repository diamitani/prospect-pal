export const KEY_PREFIX = "sg_live_";
// Public demo/playground key: seeded into the in-memory store only (see runtime.ts).
// It is not a provider credential. Override per deployment with
// NEXT_PUBLIC_DEMO_API_KEY to rotate it without a code change.
export const DEMO_API_KEY =
  process.env.NEXT_PUBLIC_DEMO_API_KEY ?? "sg_live_demo_playground_change_me";

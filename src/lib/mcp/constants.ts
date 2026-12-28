export const KEY_PREFIX = "sg_live_";
// No public/demo API key exists. MCP callers authenticate with their own
// sg_live_ key, or (dashboard only) their signed-in session, which runs
// demo-labeled stub providers until they hold an entitlement. Demo/sample
// tool output is labeled demo:true; it never needs a shared credential.

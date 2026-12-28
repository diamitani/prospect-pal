# Security notes

## Secrets policy

- Never commit real credentials. `.mcp.json` and `.env.example` carry
  placeholders only; real values live in local `.env*` files (gitignored)
  or the deployment platform's env settings.
- The demo playground key (`DEMO_API_KEY` in `src/lib/mcp/constants.ts`)
  is a public, in-memory-only demo credential, not a provider secret.
  Rotate it per deployment with `NEXT_PUBLIC_DEMO_API_KEY`.

## 2026-12-15 scrub

A Supabase anon key and service-role key were previously committed in
`.mcp.json` in this public repository. They have been replaced with
placeholders in the working tree. **Removing them from HEAD does not
un-expose them**: they remain in git history until history is rewritten,
and must be treated as compromised.

Owner rotation checklist (provider-side, not done by this commit):

1. Rotate the Supabase project's JWT secret / API keys (this invalidates
   both the exposed anon key and the exposed service-role key), then
   update every deployment env that used them.
2. If the self-hosted n8n encryption key was ever shared outside its
   host, rotate it and re-encrypt stored n8n credentials. (Only
   placeholder values were found in this repo.)
3. Decide: rewrite git history to purge the exposed keys, and/or make
   this repository private. Rotation (step 1) is required either way.

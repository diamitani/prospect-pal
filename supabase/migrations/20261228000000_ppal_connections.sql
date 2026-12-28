-- Prospect Pal "connect your instance" credential vault.
--
-- One row per (user, provider): the user's own n8n / Twenty / Salesforce
-- instance URL and/or an API secret for n8n, Anthropic, OpenAI, OpenRouter,
-- HubSpot, Twenty, Salesforce, Composio, Apollo, Smartlead, or Instantly.
--
-- encrypted_secret is AES-256-GCM ciphertext produced server-side with
-- CONNECTIONS_ENCRYPTION_KEY (see src/lib/connections/vault.ts). Plaintext
-- secrets are never stored, and this table must never be exposed to the
-- browser: API routes select metadata columns only.
--
-- Namespaced ppal_ for the shared Enably Supabase project, same as
-- 20261110000000_ppal_namespaced_tables.sql. Safe to apply there.

CREATE TABLE IF NOT EXISTS public.ppal_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL
    CHECK (provider IN (
      'n8n', 'anthropic', 'openai', 'openrouter', 'hubspot', 'twenty',
      'salesforce', 'composio', 'apollo', 'smartlead', 'instantly'
    )),
  instance_url TEXT,
  encrypted_secret TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'untested'
    CHECK (status IN ('untested', 'ok', 'error')),
  last_tested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_ppal_connections_user_id
  ON public.ppal_connections(user_id);

-- Reuse the ppal updated_at trigger function when present; define it here
-- too so this migration also applies standalone.
CREATE OR REPLACE FUNCTION public.set_ppal_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ppal_connections_updated_at ON public.ppal_connections;
CREATE TRIGGER ppal_connections_updated_at
  BEFORE UPDATE ON public.ppal_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_ppal_updated_at();

ALTER TABLE public.ppal_connections ENABLE ROW LEVEL SECURITY;

-- Owner-scoped policies (service role bypasses RLS; the app's server routes
-- use the service role with an explicit user_id filter, these policies are
-- defense-in-depth for any user-scoped client access).
DROP POLICY IF EXISTS "ppal_connections_owner" ON public.ppal_connections;
CREATE POLICY "ppal_connections_owner" ON public.ppal_connections
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

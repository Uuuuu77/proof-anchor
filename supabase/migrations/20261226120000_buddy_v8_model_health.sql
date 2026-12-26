-- BUDDY v8: daily model health checks for the chat gateway.
-- Rows are written by the app route through the server database connection after
-- the buddy-model-health Edge Function probes Groq and Google.

CREATE TABLE IF NOT EXISTS public.buddy_model_health (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('groq','google')),
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pass','fail')),
  error TEXT,
  latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.buddy_model_health ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_model_health_select ON public.buddy_model_health;
CREATE POLICY buddy_model_health_select ON public.buddy_model_health
  FOR SELECT TO authenticated
  USING (public.is_buddy_workspace_member() AND owner_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.buddy_model_health FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS buddy_model_health_owner_checked_idx
  ON public.buddy_model_health(owner_id, provider, checked_at DESC);

-- Verification queries:
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'buddy_model_health';
-- SELECT policyname, cmd, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'buddy_model_health';

-- BUDDY v7 Phase 1 foundations.
-- Apply through `supabase db push` (or the Supabase SQL editor) before deploying the gateway and app changes.
-- Every table follows the existing pattern: RLS enabled, membership plus owner check.

-- 1. Settings first, so the gateway can always read the kill switch and budget.
CREATE TABLE IF NOT EXISTS public.buddy_settings (
  owner_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  kill_switch BOOLEAN NOT NULL DEFAULT false,
  daily_budget_usd NUMERIC(12, 4) NOT NULL DEFAULT 1.0000 CHECK (daily_budget_usd >= 0),
  nudge_budget_per_day INTEGER NOT NULL DEFAULT 3 CHECK (nudge_budget_per_day >= 0),
  quiet_hours JSONB NOT NULL DEFAULT '{"start":"21:00","end":"07:00"}'::jsonb,
  timezone TEXT NOT NULL DEFAULT 'Africa/Nairobi',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Bud registry. Seeded from buds/<slug>/BUD.md by scripts/seed-buds.mjs.
CREATE TABLE IF NOT EXISTS public.buddy_buds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  charter_md TEXT NOT NULL DEFAULT '',
  tools JSONB NOT NULL DEFAULT '[]'::jsonb,
  permission_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  model_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  runner TEXT NOT NULL DEFAULT 'github-actions',
  memory_namespace TEXT NOT NULL,
  data_classes JSONB NOT NULL DEFAULT '["P0"]'::jsonb,
  rule_of_two JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, slug),
  CHECK (data_classes <@ '["P0","P1"]'::jsonb)
);

CREATE TABLE IF NOT EXISTS public.buddy_repos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.buddy_projects(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  default_branch TEXT NOT NULL DEFAULT 'main',
  installation_id BIGINT,
  protected_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, full_name)
);

CREATE TABLE IF NOT EXISTS public.buddy_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bud_id UUID REFERENCES public.buddy_buds(id) ON DELETE SET NULL,
  project_id UUID REFERENCES public.buddy_projects(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'code',
  brief JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','planned','awaiting_approval','running','needs_review','done','failed','cancelled')),
  risk_tier TEXT NOT NULL DEFAULT 'T1' CHECK (risk_tier IN ('T0','T1','T2','T3')),
  budget_usd NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (budget_usd >= 0),
  cost_usd NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  parent_task_id UUID REFERENCES public.buddy_tasks(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Append-only audit events. Insert and select only for the app.
CREATE TABLE IF NOT EXISTS public.buddy_task_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.buddy_tasks(id) ON DELETE SET NULL,
  bud_id UUID REFERENCES public.buddy_buds(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_usd NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.buddy_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.buddy_tasks(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('plan','run_report','brief','decision_record')),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_id, type, version)
);

CREATE TABLE IF NOT EXISTS public.buddy_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.buddy_tasks(id) ON DELETE CASCADE,
  artifact_id UUID REFERENCES public.buddy_artifacts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.buddy_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.buddy_tasks(id) ON DELETE CASCADE,
  artifact_id UUID REFERENCES public.buddy_artifacts(id) ON DELETE SET NULL,
  gate TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approve','reject','revise')),
  note TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Trust ladder. Merge, spend_money and external messages are capped at L2.
CREATE TABLE IF NOT EXISTS public.buddy_trust (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bud_id UUID NOT NULL REFERENCES public.buddy_buds(id) ON DELETE CASCADE,
  action_class TEXT NOT NULL CHECK (action_class IN ('read_repo','comment','open_draft_pr','push_branch','merge','send_message','spend_money')),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 0 AND 3),
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bud_id, action_class),
  CHECK (NOT (action_class IN ('merge','spend_money','send_message') AND level > 2))
);

CREATE TABLE IF NOT EXISTS public.buddy_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  score NUMERIC(12, 4) NOT NULL DEFAULT 0,
  seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Memory provenance. Existing memories were written by John, so they keep privileged context.
ALTER TABLE public.buddy_memories
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'john_stated',
  ADD COLUMN IF NOT EXISTS trust TEXT NOT NULL DEFAULT 'john_confirmed',
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS written_by TEXT NOT NULL DEFAULT 'john',
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

DO $$
BEGIN
  ALTER TABLE public.buddy_memories ADD CONSTRAINT buddy_memories_source_check CHECK (source IN ('john_stated','repo_observed','web','tool_output','agent_inferred'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.buddy_memories ADD CONSTRAINT buddy_memories_trust_check CHECK (trust IN ('john_confirmed','unreviewed'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 6. Indexes.
CREATE INDEX IF NOT EXISTS buddy_buds_owner_idx ON public.buddy_buds(owner_id);
CREATE INDEX IF NOT EXISTS buddy_tasks_owner_created_idx ON public.buddy_tasks(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS buddy_tasks_owner_status_idx ON public.buddy_tasks(owner_id, status);
CREATE INDEX IF NOT EXISTS buddy_task_events_owner_created_idx ON public.buddy_task_events(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS buddy_task_events_task_idx ON public.buddy_task_events(task_id, created_at);
CREATE INDEX IF NOT EXISTS buddy_artifacts_task_idx ON public.buddy_artifacts(task_id, type, version DESC);
CREATE INDEX IF NOT EXISTS buddy_approvals_task_idx ON public.buddy_approvals(task_id, decided_at DESC);
CREATE INDEX IF NOT EXISTS buddy_signals_owner_idx ON public.buddy_signals(owner_id, created_at DESC);

-- 7. RLS: membership plus ownership for the tables the app reads and writes.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['buddy_settings','buddy_buds','buddy_repos','buddy_tasks','buddy_artifacts','buddy_comments','buddy_approvals','buddy_signals'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS buddy_member_owns_rows ON public.%I', table_name);
    EXECUTE format('CREATE POLICY buddy_member_owns_rows ON public.%I FOR ALL TO authenticated USING (public.is_buddy_workspace_member() AND owner_id = auth.uid()) WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid())', table_name);
  END LOOP;
END $$;

-- 8. buddy_task_events: append-only. No update, delete, or truncate for the app,
-- and a trigger blocks changes even for elevated roles.
ALTER TABLE public.buddy_task_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_task_events_select ON public.buddy_task_events;
DROP POLICY IF EXISTS buddy_task_events_insert ON public.buddy_task_events;
CREATE POLICY buddy_task_events_select ON public.buddy_task_events FOR SELECT TO authenticated USING (public.is_buddy_workspace_member() AND owner_id = auth.uid());
CREATE POLICY buddy_task_events_insert ON public.buddy_task_events FOR INSERT TO authenticated WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());
REVOKE UPDATE, DELETE, TRUNCATE ON public.buddy_task_events FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.buddy_task_events_prevent_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'buddy_task_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS buddy_task_events_append_only ON public.buddy_task_events;
CREATE TRIGGER buddy_task_events_append_only BEFORE UPDATE OR DELETE ON public.buddy_task_events FOR EACH ROW EXECUTE FUNCTION public.buddy_task_events_prevent_change();

-- 9. buddy_trust: read-only for the app. Writes happen only through the explicit approval action using the service role.
ALTER TABLE public.buddy_trust ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_trust_select ON public.buddy_trust;
CREATE POLICY buddy_trust_select ON public.buddy_trust FOR SELECT TO authenticated USING (public.is_buddy_workspace_member() AND owner_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.buddy_trust FROM anon, authenticated;

-- 10. updated_at triggers.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['buddy_settings','buddy_buds','buddy_repos','buddy_tasks','buddy_artifacts','buddy_trust'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', table_name, table_name);
  END LOOP;
END $$;

-- 11. One settings row per workspace member. New members get one automatically.
INSERT INTO public.buddy_settings (owner_id)
SELECT user_id FROM public.buddy_workspace_members
ON CONFLICT (owner_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.buddy_seed_settings_for_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.buddy_settings (owner_id) VALUES (NEW.user_id) ON CONFLICT (owner_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS buddy_workspace_member_settings ON public.buddy_workspace_members;
CREATE TRIGGER buddy_workspace_member_settings AFTER INSERT ON public.buddy_workspace_members FOR EACH ROW EXECUTE FUNCTION public.buddy_seed_settings_for_member();

-- Verification queries (run after apply and paste the output):
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'buddy_%' ORDER BY tablename;
-- SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'buddy_%' ORDER BY tablename, policyname;
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'buddy_memories' ORDER BY ordinal_position;

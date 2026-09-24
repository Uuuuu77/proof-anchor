-- Buddy workspace security. Apply through `supabase db push` before deploying this build.
-- No member row is created automatically: an explicit allowlist entry is required before access is possible.

CREATE TABLE IF NOT EXISTS public.buddy_workspace_members (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.buddy_workspace_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.buddy_workspace_members FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_buddy_workspace_member()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.buddy_workspace_members WHERE user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.is_buddy_workspace_member() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_buddy_workspace_member() TO authenticated;

CREATE TABLE IF NOT EXISTS public.buddy_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', repo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.buddy_instructions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.buddy_projects(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(project_id)
);
CREATE TABLE IF NOT EXISTS public.buddy_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.buddy_projects(id) ON DELETE CASCADE,
  content TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.buddy_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Buddy workspace', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.buddy_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.buddy_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')), content TEXT NOT NULL, model_used TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.buddy_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.buddy_conversations(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL, detail_json JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Existing installs previously created these tables without ownership. Do not expose old rows.
ALTER TABLE public.buddy_projects ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.buddy_instructions ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.buddy_memories ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.buddy_conversations ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.buddy_messages ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.buddy_actions ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['buddy_projects','buddy_instructions','buddy_memories','buddy_conversations','buddy_messages','buddy_actions'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS buddy_member_owns_rows ON public.%I', table_name);
    EXECUTE format('CREATE POLICY buddy_member_owns_rows ON public.%I FOR ALL TO authenticated USING (public.is_buddy_workspace_member() AND owner_id = auth.uid()) WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid())', table_name);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS buddy_projects_owner_id_idx ON public.buddy_projects(owner_id);
CREATE INDEX IF NOT EXISTS buddy_memories_owner_project_idx ON public.buddy_memories(owner_id, project_id, created_at DESC);

-- Production setup (replace the email, then verify it returns exactly one row):
-- INSERT INTO public.buddy_workspace_members (user_id)
-- SELECT id FROM auth.users WHERE lower(email) = lower('john@example.com');
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'buddy_%';
-- SELECT tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'buddy_%';

-- Existing Proof File tables also require the same explicit workspace membership.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['profiles','conversations','messages','proof_items'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Users view own profile" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users insert own profile" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users update own profile" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users delete own profile" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users view own conversations" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users insert own conversations" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users update own conversations" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users delete own conversations" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users view own messages" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users insert own messages" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users update own messages" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users delete own messages" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users view own proof items" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users insert own proof items" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users update own proof items" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "Users delete own proof items" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS buddy_member_owns_user_rows ON public.%I', table_name);
    EXECUTE format('CREATE POLICY buddy_member_owns_user_rows ON public.%I FOR ALL TO authenticated USING (public.is_buddy_workspace_member() AND user_id = auth.uid()) WITH CHECK (public.is_buddy_workspace_member() AND user_id = auth.uid())', table_name);
  END LOOP;
END $$;

-- BUDDY v7 Phase 6: Buddy Node registry and queued task status.

CREATE TABLE IF NOT EXISTS public.buddy_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'home',
  allowlist JSONB NOT NULL DEFAULT '[]'::jsonb,
  local_models JSONB NOT NULL DEFAULT '["ollama"]'::jsonb,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);

ALTER TABLE public.buddy_nodes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_nodes_owner ON public.buddy_nodes;
CREATE POLICY buddy_nodes_owner ON public.buddy_nodes
  FOR ALL TO authenticated
  USING (public.is_buddy_workspace_member() AND owner_id = auth.uid())
  WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());

CREATE INDEX IF NOT EXISTS buddy_nodes_owner_idx
  ON public.buddy_nodes(owner_id, last_seen_at DESC);

DROP TRIGGER IF EXISTS update_buddy_nodes_updated_at ON public.buddy_nodes;
CREATE TRIGGER update_buddy_nodes_updated_at BEFORE UPDATE ON public.buddy_nodes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Allow tasks to wait in a visible queue while no Buddy Node is online.
ALTER TABLE public.buddy_tasks DROP CONSTRAINT IF EXISTS buddy_tasks_status_check;
ALTER TABLE public.buddy_tasks ADD CONSTRAINT buddy_tasks_status_check
  CHECK (status IN ('draft','planned','queued','awaiting_approval','running','needs_review','done','failed','cancelled'));

-- Verification queries:
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'buddy_nodes';
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'buddy_tasks_status_check';

-- BUDDY v7 Phase 5: trace review queue.
-- John annotates the first upstream failure of a trace in free text before any
-- metric or eval report is written for that trace. Metrics depend on a non-empty
-- annotation (annotated_at IS NOT NULL).

CREATE TABLE IF NOT EXISTS public.buddy_trace_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trace_event_id UUID NOT NULL REFERENCES public.buddy_task_events(id) ON DELETE CASCADE,
  annotation TEXT NOT NULL DEFAULT '',
  annotated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, trace_event_id)
);

ALTER TABLE public.buddy_trace_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_trace_reviews_owner ON public.buddy_trace_reviews;
CREATE POLICY buddy_trace_reviews_owner ON public.buddy_trace_reviews
  FOR ALL TO authenticated
  USING (public.is_buddy_workspace_member() AND owner_id = auth.uid())
  WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());

CREATE INDEX IF NOT EXISTS buddy_trace_reviews_owner_idx
  ON public.buddy_trace_reviews(owner_id, annotated_at DESC);
CREATE INDEX IF NOT EXISTS buddy_trace_reviews_event_idx
  ON public.buddy_trace_reviews(trace_event_id);

DO $$
BEGIN
  DROP TRIGGER IF EXISTS update_buddy_trace_reviews_updated_at ON public.buddy_trace_reviews;
  CREATE TRIGGER update_buddy_trace_reviews_updated_at
    BEFORE UPDATE ON public.buddy_trace_reviews
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
END $$;

-- Verification queries:
-- SELECT count(*) FROM public.buddy_trace_reviews;
-- SELECT * FROM public.buddy_trace_reviews WHERE annotated_at IS NULL;

-- BUDDY v7 Phase 5: eval metrics writer.
-- An eval report may only be written for a trace that has a non-empty annotation.
-- The trigger enforces this at the database level in addition to the app guard.

CREATE TABLE IF NOT EXISTS public.buddy_eval_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trace_event_id UUID NOT NULL REFERENCES public.buddy_task_events(id) ON DELETE CASCADE,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, trace_event_id)
);

ALTER TABLE public.buddy_eval_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_eval_reports_owner ON public.buddy_eval_reports;
CREATE POLICY buddy_eval_reports_owner ON public.buddy_eval_reports
  FOR ALL TO authenticated
  USING (public.is_buddy_workspace_member() AND owner_id = auth.uid())
  WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());

CREATE INDEX IF NOT EXISTS buddy_eval_reports_owner_idx
  ON public.buddy_eval_reports(owner_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.buddy_eval_reports_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.buddy_trace_can_write_metrics(NEW.trace_event_id) THEN
    RAISE EXCEPTION 'trace must be annotated before eval metrics are written';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS buddy_eval_reports_require_annotation ON public.buddy_eval_reports;
CREATE TRIGGER buddy_eval_reports_require_annotation
  BEFORE INSERT OR UPDATE ON public.buddy_eval_reports
  FOR EACH ROW EXECUTE FUNCTION public.buddy_eval_reports_guard();

-- Verification queries:
-- SELECT count(*) FROM public.buddy_eval_reports;
-- INSERT INTO public.buddy_eval_reports (owner_id, trace_event_id) VALUES (auth.uid(), '00000000-0000-0000-0000-000000000000'); -- should fail

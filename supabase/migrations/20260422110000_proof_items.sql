-- ACTION REQUIRED: Run this migration in Supabase SQL Editor for project fuanoafqqoqscokxiozb.
-- SQL Editor: https://supabase.com/dashboard/project/fuanoafqqoqscokxiozb/sql/new
-- Run order: 1) 20260420131023_cf36ff88-ff32-43ec-942e-0c591fb30afe.sql, 2) 20260422110000_proof_items.sql

CREATE TABLE public.proof_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('built','learned','shipped','endured')),
  content JSONB NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_proof_items_user_section
  ON public.proof_items(user_id, section, position);

ALTER TABLE public.proof_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own proof items" ON public.proof_items
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own proof items" ON public.proof_items
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own proof items" ON public.proof_items
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own proof items" ON public.proof_items
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.sanitize_proof_item_content(in_content JSONB)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  key TEXT;
  sanitized JSONB := COALESCE(in_content, '{}'::jsonb);
BEGIN
  FOREACH key IN ARRAY ARRAY['id','title','description','link','date','text']
  LOOP
    IF sanitized ? key THEN
      sanitized := jsonb_set(
        sanitized,
        ARRAY[key],
        to_jsonb(regexp_replace(COALESCE(sanitized ->> key, ''), '<[^>]*>', '', 'g')),
        true
      );
    END IF;
  END LOOP;

  RETURN sanitized;
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitize_proof_items_content_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.content := public.sanitize_proof_item_content(NEW.content);
  RETURN NEW;
END;
$$;

CREATE TRIGGER sanitize_proof_items_content
  BEFORE INSERT OR UPDATE ON public.proof_items
  FOR EACH ROW EXECUTE FUNCTION public.sanitize_proof_items_content_trigger();

CREATE TRIGGER update_proof_items_updated_at
  BEFORE UPDATE ON public.proof_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

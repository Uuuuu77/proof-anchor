-- BUDDY v9 P0 runtime: one backend data path for chat.
-- Additive only. Do not run on the shared project until John approves.
-- Apply AFTER 20261226120000_buddy_v8_model_health.sql (the model health table).
--
-- This migration adds:
--   1. buddy_budget_reservations: short-lived holds so two chats cannot spend
--      the same daily budget at once.
--   2. RLS insert policy for buddy_model_health so the user-scoped Next.js
--      route saves probe rows through RLS instead of a server database connection.
--   3. Three RPCs used by /api/chat:
--        buddy_start_chat_turn  - policy + atomic budget hold + save user message
--        buddy_finish_chat_turn - save assistant message + model_call event + settle hold
--        buddy_fail_chat_turn   - release a hold when no reply is saved
--      All three run as the signed-in user (SECURITY INVOKER), so RLS applies.

-- 1. Budget reservations.
CREATE TABLE IF NOT EXISTS public.buddy_budget_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.buddy_conversations(id) ON DELETE CASCADE,
  user_message_id UUID REFERENCES public.buddy_messages(id) ON DELETE CASCADE,
  amount_usd NUMERIC(12, 4) NOT NULL CHECK (amount_usd >= 0),
  actual_cost_usd NUMERIC(12, 4) CHECK (actual_cost_usd IS NULL OR actual_cost_usd >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '2 minutes',
  settled_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ
);

ALTER TABLE public.buddy_budget_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS buddy_budget_reservations_member ON public.buddy_budget_reservations;
CREATE POLICY buddy_budget_reservations_member ON public.buddy_budget_reservations
  FOR ALL TO authenticated
  USING (public.is_buddy_workspace_member() AND owner_id = auth.uid())
  WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());
REVOKE ALL ON public.buddy_budget_reservations FROM anon;

CREATE INDEX IF NOT EXISTS buddy_budget_reservations_owner_created_idx
  ON public.buddy_budget_reservations(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS buddy_budget_reservations_open_idx
  ON public.buddy_budget_reservations(owner_id, expires_at)
  WHERE settled_at IS NULL AND released_at IS NULL;

CREATE INDEX IF NOT EXISTS buddy_messages_conversation_created_idx
  ON public.buddy_messages(conversation_id, created_at, id);
CREATE INDEX IF NOT EXISTS buddy_messages_owner_created_idx
  ON public.buddy_messages(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS buddy_conversations_owner_created_idx
  ON public.buddy_conversations(owner_id, created_at DESC);

-- 2. Model health rows are written by the user-scoped Next.js route through RLS.
-- The base table and read policy come from 20261226120000_buddy_v8_model_health.sql.
DROP POLICY IF EXISTS buddy_model_health_insert ON public.buddy_model_health;
CREATE POLICY buddy_model_health_insert ON public.buddy_model_health
  FOR INSERT TO authenticated
  WITH CHECK (public.is_buddy_workspace_member() AND owner_id = auth.uid());
GRANT INSERT ON public.buddy_model_health TO authenticated;

-- 3a. Start a chat turn.
-- Locks the owner settings row, checks the kill switch, rate limit and daily
-- budget (tasks + chat model_call events + open holds), then creates the
-- conversation and user message (or verifies the retry target) and inserts the
-- hold. Nothing is saved when a gate denies the call.
CREATE OR REPLACE FUNCTION public.buddy_start_chat_turn(
  p_conversation_id UUID,
  p_prompt TEXT,
  p_title TEXT,
  p_estimate_usd NUMERIC DEFAULT 0.001,
  p_retry_of UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner UUID := auth.uid();
  v_settings RECORD;
  v_tz TEXT;
  v_start TIMESTAMPTZ;
  v_spent NUMERIC := 0;
  v_budget NUMERIC;
  v_estimate NUMERIC := GREATEST(COALESCE(p_estimate_usd, 0.001), 0);
  v_conversation_id UUID := p_conversation_id;
  v_user_message_id UUID;
  v_reservation_id UUID;
  v_recent INTEGER;
  v_prompt TEXT := btrim(COALESCE(p_prompt, ''));
  v_title TEXT := LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'Buddy workspace'), 120);
  v_existing RECORD;
  v_target RECORD;
BEGIN
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'signed_out');
  END IF;

  -- Serialize chat starts per owner so two calls cannot spend one budget line.
  SELECT kill_switch, daily_budget_usd, timezone
    INTO v_settings
    FROM public.buddy_settings
   WHERE owner_id = v_owner
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'settings_unavailable', 'reason', 'Buddy settings are unavailable. Buddy stays paused until settings load.');
  END IF;

  IF v_settings.kill_switch IS DISTINCT FROM false THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'paused', 'reason', 'Buddy is paused. Turn off the kill switch in settings to resume.');
  END IF;

  -- Per-owner limit: at most 20 chat starts in the last minute.
  SELECT count(*) INTO v_recent
    FROM public.buddy_budget_reservations
   WHERE owner_id = v_owner
     AND created_at > now() - interval '1 minute';
  IF v_recent >= 20 THEN
    RETURN jsonb_build_object('allowed', false, 'code', 'rate_limited', 'reason', 'Too many messages. Wait a minute and try again.');
  END IF;

  v_tz := COALESCE(NULLIF(v_settings.timezone, ''), 'Africa/Nairobi');
  BEGIN
    v_start := date_trunc('day', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz;
  EXCEPTION WHEN others THEN
    v_tz := 'Africa/Nairobi';
    v_start := date_trunc('day', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz;
  END;

  SELECT COALESCE(SUM(cost_usd), 0) INTO v_spent
    FROM public.buddy_tasks
   WHERE owner_id = v_owner AND created_at >= v_start;
  v_spent := v_spent + COALESCE((
    SELECT SUM(cost_usd) FROM public.buddy_task_events
     WHERE owner_id = v_owner AND created_at >= v_start
       AND event_type = 'model_call' AND task_id IS NULL
  ), 0);
  v_spent := v_spent + COALESCE((
    SELECT SUM(amount_usd) FROM public.buddy_budget_reservations
     WHERE owner_id = v_owner AND created_at >= v_start
       AND settled_at IS NULL AND released_at IS NULL AND expires_at > now()
  ), 0);

  v_budget := v_settings.daily_budget_usd;
  IF v_budget IS NULL OR v_budget <= 0 THEN
    INSERT INTO public.buddy_task_events (owner_id, event_type, payload)
    VALUES (v_owner, 'policy_decision', jsonb_build_object(
      'policy', 'enforceBudget', 'allowed', false,
      'reason', 'Daily model budget is zero. Raise it in settings to allow model calls.',
      'spent_usd', v_spent
    ));
    RETURN jsonb_build_object('allowed', false, 'code', 'budget',
      'reason', 'Daily model budget is zero. Raise it in settings to allow model calls.',
      'spent_usd', v_spent, 'budget_usd', v_budget);
  END IF;

  IF v_spent + v_estimate > v_budget + 0.000000001 THEN
    INSERT INTO public.buddy_task_events (owner_id, event_type, payload)
    VALUES (v_owner, 'policy_decision', jsonb_build_object(
      'policy', 'enforceBudget', 'allowed', false,
      'reason', 'Daily model budget reached. Model calls resume after the daily reset.',
      'spent_usd', v_spent
    ));
    RETURN jsonb_build_object('allowed', false, 'code', 'budget',
      'reason', 'Daily model budget reached. Model calls resume after the daily reset.',
      'spent_usd', v_spent, 'budget_usd', v_budget);
  END IF;

  IF p_retry_of IS NOT NULL THEN
    IF v_conversation_id IS NULL THEN
      RETURN jsonb_build_object('allowed', false, 'code', 'bad_request', 'reason', 'Conversation id is required for a retry.');
    END IF;

    SELECT id, conversation_id, role, created_at
      INTO v_target
      FROM public.buddy_messages
     WHERE id = p_retry_of
       AND conversation_id = v_conversation_id
       AND owner_id = v_owner;
    IF NOT FOUND OR v_target.role <> 'user' THEN
      RETURN jsonb_build_object('allowed', false, 'code', 'not_found', 'reason', 'Message not found.');
    END IF;

    -- Only the newest message can be retried. An assistant reply after it
    -- means the turn already has an answer.
    IF EXISTS (
      SELECT 1 FROM public.buddy_messages m
       WHERE m.conversation_id = v_conversation_id
         AND m.owner_id = v_owner
         AND (m.created_at > v_target.created_at
              OR (m.created_at = v_target.created_at AND m.id > v_target.id))
    ) THEN
      RETURN jsonb_build_object('allowed', false, 'code', 'conflict', 'reason', 'Only the newest message can be retried.');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.buddy_budget_reservations r
       WHERE r.owner_id = v_owner
         AND r.user_message_id = p_retry_of
         AND r.settled_at IS NULL
         AND r.released_at IS NULL
         AND r.expires_at > now()
    ) THEN
      RETURN jsonb_build_object('allowed', false, 'code', 'conflict', 'reason', 'A reply is already in progress for this message.');
    END IF;

    v_user_message_id := p_retry_of;
  ELSE
    IF v_prompt = '' OR char_length(v_prompt) > 12000 THEN
      RETURN jsonb_build_object('allowed', false, 'code', 'bad_request', 'reason', 'Prompt must be between 1 and 12,000 characters.');
    END IF;

    IF v_conversation_id IS NULL THEN
      INSERT INTO public.buddy_conversations (owner_id, title)
      VALUES (v_owner, v_title)
      RETURNING id INTO v_conversation_id;
    ELSE
      SELECT id INTO v_existing
        FROM public.buddy_conversations
       WHERE id = v_conversation_id AND owner_id = v_owner;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('allowed', false, 'code', 'not_found', 'reason', 'Conversation not found.');
      END IF;
    END IF;

    INSERT INTO public.buddy_messages (owner_id, conversation_id, role, content)
    VALUES (v_owner, v_conversation_id, 'user', v_prompt)
    RETURNING id INTO v_user_message_id;
  END IF;

  INSERT INTO public.buddy_budget_reservations
    (owner_id, conversation_id, user_message_id, amount_usd)
  VALUES (v_owner, v_conversation_id, v_user_message_id, v_estimate)
  RETURNING id INTO v_reservation_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'conversation_id', v_conversation_id,
    'user_message_id', v_user_message_id,
    'reservation_id', v_reservation_id,
    'spent_usd', v_spent,
    'budget_usd', v_budget
  );
END;
$$;

-- 3b. Finish a chat turn. Saves the assistant message, logs model/tokens/cost
-- in one model_call event, and settles the hold in one transaction.
CREATE OR REPLACE FUNCTION public.buddy_finish_chat_turn(
  p_reservation_id UUID,
  p_conversation_id UUID,
  p_reply TEXT,
  p_requested_provider TEXT,
  p_provider TEXT,
  p_model TEXT,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER,
  p_cost_usd NUMERIC,
  p_cost_estimated BOOLEAN,
  p_fallback_from TEXT,
  p_duration_ms INTEGER,
  p_stopped BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner UUID := auth.uid();
  v_hold RECORD;
  v_reply TEXT := COALESCE(p_reply, '');
  v_cost NUMERIC := GREATEST(COALESCE(p_cost_usd, 0), 0);
  v_message_id UUID;
BEGIN
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'signed_out');
  END IF;

  SELECT id, conversation_id
    INTO v_hold
    FROM public.buddy_budget_reservations
   WHERE id = p_reservation_id
     AND owner_id = v_owner
     AND settled_at IS NULL
     AND released_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'conflict');
  END IF;
  IF v_hold.conversation_id IS DISTINCT FROM p_conversation_id OR v_reply = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_request');
  END IF;

  INSERT INTO public.buddy_messages (owner_id, conversation_id, role, content, model_used)
  VALUES (v_owner, p_conversation_id, 'assistant', v_reply, p_model)
  RETURNING id INTO v_message_id;

  INSERT INTO public.buddy_task_events (owner_id, event_type, payload, cost_usd)
  VALUES (
    v_owner,
    'model_call',
    jsonb_build_object(
      'requested_provider', p_requested_provider,
      'used_provider', p_provider,
      'provider', p_provider,
      'model', p_model,
      'fallback_from', p_fallback_from,
      'input_tokens', p_input_tokens,
      'output_tokens', p_output_tokens,
      'cost_estimated', COALESCE(p_cost_estimated, false),
      'duration_ms', p_duration_ms,
      'stopped', COALESCE(p_stopped, false),
      'conversation_id', p_conversation_id
    ),
    v_cost
  );

  UPDATE public.buddy_budget_reservations
     SET settled_at = now(), actual_cost_usd = v_cost
   WHERE id = p_reservation_id AND owner_id = v_owner;

  RETURN jsonb_build_object('ok', true, 'assistant_message_id', v_message_id, 'cost_usd', v_cost);
END;
$$;

-- 3c. Release a hold when no assistant message is saved.
CREATE OR REPLACE FUNCTION public.buddy_fail_chat_turn(p_reservation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_owner UUID := auth.uid();
  v_updated INTEGER := 0;
BEGIN
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'signed_out');
  END IF;

  UPDATE public.buddy_budget_reservations
     SET released_at = now()
   WHERE id = p_reservation_id
     AND owner_id = v_owner
     AND settled_at IS NULL
     AND released_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN jsonb_build_object('ok', v_updated > 0);
END;
$$;

-- Only signed-in users may call these RPCs.
REVOKE ALL ON FUNCTION public.buddy_start_chat_turn(UUID, TEXT, TEXT, NUMERIC, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buddy_start_chat_turn(UUID, TEXT, TEXT, NUMERIC, UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.buddy_finish_chat_turn(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, NUMERIC, BOOLEAN, TEXT, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buddy_finish_chat_turn(UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, NUMERIC, BOOLEAN, TEXT, INTEGER, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.buddy_fail_chat_turn(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.buddy_fail_chat_turn(UUID) TO authenticated;

-- Verification queries (run after apply, paste the output in the PR):
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('buddy_budget_reservations','buddy_model_health');
-- SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('buddy_budget_reservations','buddy_model_health') ORDER BY tablename, policyname;
-- SELECT proname, prosecdef FROM pg_proc WHERE proname IN ('buddy_start_chat_turn','buddy_finish_chat_turn','buddy_fail_chat_turn');

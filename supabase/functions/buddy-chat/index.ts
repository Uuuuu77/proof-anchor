import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPT = `You are Buddy — a calm, insightful personal companion built into a founder's proof file...`;

const callModel = async (apiKey: string, model: string, messages: unknown[]) => {
  return fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages, stream: true }),
  });
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await supabase.auth.getClaims(token);
    const userId = claims?.claims?.sub;
    if (claimsErr || !userId) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const sixtySecondsAgo = new Date(Date.now() - 60_000).toISOString();
    const { count } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("role", "user")
      .gte("created_at", sixtySecondsAgo);

    if ((count ?? 0) > 20) {
      return new Response(JSON.stringify({ error: "You're sending messages quickly — take a breath." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { messages, proofContext } = await req.json();
    if (!Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages must be an array" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      return new Response(JSON.stringify({ error: "LOVABLE_API_KEY not configured" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    let contextBlock = "";
    if (proofContext && typeof proofContext === "object") {
      const built = Array.isArray(proofContext.built) ? proofContext.built : [];
      const learned = Array.isArray(proofContext.learned) ? proofContext.learned : [];
      const shipped = Array.isArray(proofContext.shipped) ? proofContext.shipped : [];
      const endured = Array.isArray(proofContext.endured) ? proofContext.endured : [];
      const fmt = (s: unknown) => String(s ?? "").slice(0, 400);
      const lines: string[] = ["\n\n---\nThe user's current proof file:\n", `BUILT (${built.length}):`];
      built.slice(0, 30).forEach((b: { title?: string; description?: string; date?: string }) => lines.push(`- ${fmt(b.title)}${b.date ? ` (${fmt(b.date)})` : ""}${b.description ? ` — ${fmt(b.description)}` : ""}`));
      lines.push(`\nLEARNED (${learned.length}):`);
      learned.slice(0, 30).forEach((l: string) => lines.push(`- ${fmt(l)}`));
      lines.push(`\nSHIPPED (${shipped.length}):`);
      shipped.slice(0, 30).forEach((s: { title?: string; date?: string }) => lines.push(`- ${fmt(s.title)}${s.date ? ` (${fmt(s.date)})` : ""}`));
      lines.push(`\nENDURED (${endured.length}):`);
      endured.slice(0, 30).forEach((e: string) => lines.push(`- ${fmt(e)}`));
      lines.push("\nReference these specifically when relevant. Don't list them back unless asked.");
      contextBlock = lines.join("\n");
    }

    const systemContent = `${SYSTEM_PROMPT}${contextBlock}`;
    const fullMessages = [{ role: "system", content: systemContent }, ...messages];

    let usedModel = "google/gemini-3-flash-preview";
    let response = await callModel(LOVABLE_API_KEY, usedModel, fullMessages);

    if (response.status === 404 || response.status === 503) {
      usedModel = "google/gemini-flash-1.5";
      response = await callModel(LOVABLE_API_KEY, usedModel, fullMessages);
    }

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "You're sending messages quickly — take a breath." }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits to your Lovable workspace." }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const text = await response.text();
      console.error(`AI gateway error model=${usedModel} status=${response.status}`, text);
      return new Response(JSON.stringify({ error: "AI gateway error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("buddy-chat error:", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});

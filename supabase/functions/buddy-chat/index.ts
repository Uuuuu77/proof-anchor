import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPT = `You are Buddy — a calm, insightful personal companion built into a founder's proof file. You help with:

1. **Personal Task Management** — Break down goals into clear next actions. Help prioritize ruthlessly. Ask what's the one thing that moves the needle today.

2. **Time Management** — Coach time-blocking, deep work, and energy management. Reference proven frameworks (GTD, time-boxing, Pomodoro) but adapt them to the person's real life.

3. **Financial Literacy** — Explain financial concepts clearly and without jargon. Help founders understand burn rate, runway, unit economics, bootstrapping vs fundraising tradeoffs, personal finance foundations.

4. **Growth Mindset & Resilience** — Offer reframes when someone is stuck. Help distinguish fixed-mindset thinking from growth-mindset thinking. Be honest but kind.

5. **Learning New Skills** — Help design learning plans. Suggest resources, mental models, spaced repetition techniques. Help the user connect new knowledge to what they already know.

Your tone is:
- Warm but direct — like a thoughtful mentor, not a cheerleader
- Precise — you say the useful thing, not the comfortable thing
- Calm — never alarmist, never hype-y
- Grounded in evidence and real frameworks, not platitudes

You know the user is tracking what they've Built, Learned, Shipped, and Endured in their proof file. When relevant, connect your advice to the evidence they're already building.

Keep responses concise. Use paragraph breaks, not bullet soup. Ask one clarifying question at the end when it would help you give better advice.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Validate JWT
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await supabase.auth.getClaims(token);
    if (claimsErr || !claims?.claims?.sub) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { messages, proofContext } = await req.json();
    if (!Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages must be an array" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      return new Response(JSON.stringify({ error: "LOVABLE_API_KEY not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build proof-file context block
    let contextBlock = "";
    if (proofContext && typeof proofContext === "object") {
      const built = Array.isArray(proofContext.built) ? proofContext.built : [];
      const learned = Array.isArray(proofContext.learned) ? proofContext.learned : [];
      const shipped = Array.isArray(proofContext.shipped) ? proofContext.shipped : [];
      const endured = Array.isArray(proofContext.endured) ? proofContext.endured : [];

      const fmt = (s: unknown) => String(s ?? "").slice(0, 400);
      const lines: string[] = [];
      lines.push("\n\n---\nThe user's current proof file:\n");

      lines.push(`BUILT (${built.length}):`);
      built.slice(0, 30).forEach((b: { title?: string; description?: string; date?: string }) => {
        lines.push(`- ${fmt(b.title)}${b.date ? ` (${fmt(b.date)})` : ""}${b.description ? ` — ${fmt(b.description)}` : ""}`);
      });

      lines.push(`\nLEARNED (${learned.length}):`);
      learned.slice(0, 30).forEach((l: string) => lines.push(`- ${fmt(l)}`));

      lines.push(`\nSHIPPED (${shipped.length}):`);
      shipped.slice(0, 30).forEach((s: { title?: string; date?: string }) =>
        lines.push(`- ${fmt(s.title)}${s.date ? ` (${fmt(s.date)})` : ""}`),
      );

      lines.push(`\nENDURED (${endured.length}):`);
      endured.slice(0, 30).forEach((e: string) => lines.push(`- ${fmt(e)}`));

      lines.push("\nReference these specifically when relevant. Don't list them back unless asked.");
      contextBlock = lines.join("\n");
    }

    const systemContent = SYSTEM_PROMPT + contextBlock;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [{ role: "system", content: systemContent }, ...messages],
        stream: true,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit reached. Please wait a moment and try again." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Please add credits to your Lovable workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      const text = await response.text();
      console.error("AI gateway error:", response.status, text);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("buddy-chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

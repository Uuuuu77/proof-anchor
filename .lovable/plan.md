

## Goal

Add a working "Buddy Assistant" chat panel that:
- Doesn't expose API keys in the browser
- Doesn't break the existing app
- Cleanly integrates the `Ask` button in the header

## Problems in the pasted code

1. **`AssistantPanel.tsx` calls `https://api.anthropic.com` directly from the browser.** This cannot work — there's no API key, no auth header, and putting one client-side would leak it. Anthropic also blocks browser CORS by default.
2. **The pasted `Index.tsx` is corrupted** — every JSX tag was stripped (likely by an HTML sanitizer in the paste). Using it as-is would white-screen the app.
3. **No backend exists yet** to safely proxy the AI request.

## Fix Strategy

Use **Lovable Cloud + Lovable AI Gateway** (no API keys for the user to manage, secure server-side calls, streaming support).

### 1. Enable Lovable Cloud
Required so we get an edge function runtime + auto-provisioned `LOVABLE_API_KEY`.

### 2. Create edge function `supabase/functions/buddy-chat/index.ts`
- Accepts `{ messages }` from the client
- Prepends the Buddy `SYSTEM_PROMPT` (kept on server, not client)
- Calls `https://ai.gateway.lovable.dev/v1/chat/completions` with `google/gemini-3-flash-preview` and `stream: true`
- Returns the SSE stream directly
- Handles `429` (rate-limited) and `402` (out of credits) with friendly JSON errors
- Registered in `supabase/config.toml` with `verify_jwt = false` so the panel works without login

### 3. Rewrite `src/components/AssistantPanel.tsx`
Keep the visual design from the pasted version (slide-in panel, header with Bot icon, suggested prompts, typing dots, textarea with Enter-to-send), but:
- Replace the direct Anthropic `fetch` with a call to the edge function at `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/buddy-chat`
- Stream tokens via SSE — parse line-by-line, update the last assistant message progressively (per Lovable AI streaming guide)
- Remove the `SYSTEM_PROMPT` constant from the client (lives in the edge function now)
- Toast-friendly error handling for 429 / 402
- Keep `MessageText` markdown-bold renderer
- Keep accessibility: focus trap on open, Escape to close, `aria-label`s

### 4. Rebuild `src/pages/Index.tsx` cleanly
The currently-deployed file is fine; we just add three things without touching anything else:
- Import `Bot` from `lucide-react` and `AssistantPanel`
- Add `const [assistantOpen, setAssistantOpen] = useState(false);`
- Insert an `Ask` button in the header nav cluster (between the nav tabs and the Download button) with the same styling tokens already used (`text-text-muted hover:text-body hover:bg-secondary`, active state `bg-accent/15 text-accent`)
- Render `<AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} />` at the bottom alongside the other dialogs

We will **not** paste the corrupted JSX from the message — we'll edit the existing working `Index.tsx` with surgical `line_replace` edits.

### 5. Type safety fixes carried over from the paste
- `addDialogSection` typed as `SectionType` (paste lost the generic)
- `handleAddItem` typed as `(formData: Record<string, string>) => void` (paste lost the generics)

## Files Touched

| File | Action |
|---|---|
| `supabase/functions/buddy-chat/index.ts` | create |
| `supabase/config.toml` | create / update — register function, `verify_jwt = false` |
| `src/components/AssistantPanel.tsx` | create (clean, streaming, no client-side keys) |
| `src/pages/Index.tsx` | edit — add import, state, Ask button, panel mount |

## What we will NOT do

- No client-side API keys
- No direct calls to Anthropic / OpenAI / Google
- No changes to existing proof-file behavior, edit mode, export, or styling tokens
- No new dependencies

## Backend requirement

Implementing this needs Lovable Cloud enabled (for the edge function + auto `LOVABLE_API_KEY`). On approval, switching to default mode will enable it as the first step.


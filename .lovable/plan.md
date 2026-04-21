

## Goal

Replace the default Lovable favicon with a calm, on-brand "B" mark, and give you a short, accurate checklist to deploy this Lovable project to Vercel via GitHub.

## Part 1 — Favicon

Create a tiny inline SVG favicon that matches the buddy aesthetic (off-white background, soft gray "B", no color, no gradients). Wire it into `index.html`. Remove the default `public/favicon.ico` so browsers don't fall back to it.

**Files**

| File | Change |
|---|---|
| `public/favicon.svg` | New — small SVG with letter "B" on off-white, neutral gray stroke. |
| `public/favicon.ico` | Delete (so browsers don't auto-request the old Lovable icon). |
| `index.html` | Replace the default favicon link with `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`. Also update `<title>` is already fine ("Buddy — Proof File"). |

No other files touched. No dependencies. No styling tokens changed.

## Part 2 — Deploy to Vercel via GitHub (checklist, no code changes)

Lovable doesn't push to Vercel from inside the editor. You connect Lovable → GitHub, then point Vercel at that repo. Steps you'll do on your side:

1. **Push to GitHub from Lovable**
   - Top-right in Lovable → GitHub → Connect → create/select a repo. Lovable will sync commits automatically after that.

2. **Import the repo in Vercel**
   - Vercel dashboard → Add New → Project → pick the GitHub repo.
   - Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`. Install command: `npm install` (defaults are correct).

3. **Environment variables** (Vercel → Project → Settings → Environment Variables). Copy these from the project's `.env`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SUPABASE_PROJECT_ID`
   
   Add them for Production + Preview. These are public client keys, safe to expose. No secret keys go in Vercel.

4. **SPA routing** — React Router needs a rewrite so deep links don't 404 on Vercel. Add `vercel.json` at repo root:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
   I'll create this file as part of the implementation.

5. **Backend stays on Lovable Cloud** — Auth, the `buddy-chat` edge function, and the database all continue to run on Lovable Cloud. Vercel only hosts the static frontend. Nothing to migrate.

6. **Auth redirect URL** — In Lovable Cloud auth settings, add your Vercel production URL (e.g. `https://your-app.vercel.app`) to the allowed Site URL / redirect URLs so email confirmation links land back on the deployed site. I'll remind you again after you have the Vercel URL.

## Files I will create/edit

| File | Change |
|---|---|
| `public/favicon.svg` | new |
| `public/favicon.ico` | delete |
| `index.html` | swap favicon link |
| `vercel.json` | new — SPA rewrite for React Router |

## What I will NOT do

- No changes to app code, styling, auth, edge functions, or proof file behavior.
- No new dependencies.
- No attempt to deploy to Vercel from inside Lovable (not supported).


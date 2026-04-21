

## Deploy to Vercel via GitHub — Complete Checklist

### Prerequisites Already Done
- `vercel.json` created at repo root with SPA rewrite rules
- `public/favicon.svg` created with "B" mark
- `public/favicon.ico` deleted

### Step 1: Push to GitHub
1. In Lovable: Click **Connectors** (sidebar root) → **GitHub** → **Connect project**
2. Authorize the Lovable GitHub App
3. Select/create a repository
4. Lovable will auto-sync your code to GitHub

### Step 2: Import in Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New** → **Project**
2. Select the GitHub repo you just connected
3. Framework preset: **Vite**
4. Build settings (defaults are correct):
   - Build command: `npm run build`
   - Output directory: `dist`
   - Install command: `npm install`

### Step 3: Environment Variables
In Vercel → Project → **Settings** → **Environment Variables**, add these from your `.env`:

| Variable | Value |
|----------|-------|
| `VITE_SUPABASE_URL` | `https://lxxblvpatvuodhcrjuwh.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx4eGJsdnBhdHZ1b2RoY3JqdXdoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY2ODI2MDEsImV4cCI6MjA5MjI1ODYwMX0.0LpJJZ_6c_eZ92eyUzYX9vq5RJsQYoVFNAhKqSk3Ieg` |
| `VITE_SUPABASE_PROJECT_ID` | `lxxblvpatvuodhcrjuwh` |

Add for **Production** + **Preview** environments. These are public client keys — safe to expose. No secret keys needed.

### Step 4: Deploy
Click **Deploy** in Vercel. After build completes, you'll get a URL like `https://your-app.vercel.app`.

### Step 5: Update Auth Redirect URL
Once you have your Vercel URL, add it to Lovable Cloud auth settings so email confirmation links work:

1. Open **Cloud → Authentication → URL Configuration**
2. Add your Vercel URL to **Site URL** and **Redirect URLs** (e.g., `https://your-app.vercel.app`)

### What's Already Handled
- Backend (auth, database, edge functions) stays on Lovable Cloud — no migration needed
- SPA routing is configured via `vercel.json` — deep links will work
- Favicon is updated — will show "B" mark on deployed site


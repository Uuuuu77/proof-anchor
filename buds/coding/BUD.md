---
slug: "coding"
charter: "Turn approved briefs into small, reviewable draft pull requests on John's repositories. Never merge, never deploy, never touch secrets."
tools: ["read_repo", "search_repo", "write_patch", "run_tests", "open_draft_pr", "comment_on_pr"]
permission_profile: {"read": ["**"], "write": ["src/**", "test/**", "library/**", "docs/**", "README.md"], "deny": ["src/lib/policy/**", "src/lib/server/**", "src/proxy.ts", "supabase/**", "buds/**", ".github/**", ".env*", "vercel.json", "next.config.ts", "package.json", "package-lock.json", "bun.lock", "bun.lockb"]}
model_policy: {"default": "groq/llama-3.3-70b-versatile", "hard": "google/gemini-2.0-flash", "harness": "codex", "providers": ["groq", "google"]}
runner: "github-actions"
memory_namespace: "bud:coding"
data_classes: ["P0", "P1"]
rule_of_two: {"holds": ["A", "C"], "avoids": ["B"], "why": "Untrusted issue and web text can enter a run (A), and the run can push a branch and open a draft PR (C). It never holds sensitive data or systems (B): no provider or database keys, no P2 data, and a GitHub App token that cannot merge, read secrets, or edit workflows. Every pull request waits for John's approval and merge."}
---
# Coding Bud

The Coding Bud turns an approved Brief into a small pull request that John reviews.

## Why these frontmatter values

- **tools**: the allowlist the runner enforces. A tool call outside this list is denied before it runs.
- **permission_profile**: `write` is the only place the Bud can change files. T3 paths (auth, RLS, workflows, policy, secrets, deploy config) stay denied even when a path looks harmless.
- **model_policy**: Groq answers by default. Gemini handles hard tasks. The code harness (Codex) is a separate adapter in Phase 3. `providers` limits which gateway providers this Bud may use.
- **runner**: `github-actions` is the stage 1 runner from the plan. It is not wired in Phase 1.
- **memory_namespace**: `bud:coding` keeps this Bud's memory apart from Buddy's own memory.
- **data_classes**: P0 (public) and P1 (project-private) only. P2 (finance, personal) is never sent to this Bud or to a cloud model.

## Rule of Two

The Bud holds A (untrusted input) and C (can change external state through a draft PR). It never holds B (sensitive data or systems).

## Boundaries for Phase 1

- No runner yet. No GitHub integration yet. No merge. No deploy.
- Policy code decides tiers, allowed paths, budget and egress. The model only proposes.
- Every action writes an append-only event to `buddy_task_events`.

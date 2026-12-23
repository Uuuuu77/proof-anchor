# BUDDY v7 runbook, Phase 5 onward

Pasted from the runbook draft on 2026-12-22. Phases 1 to 4 are not in this file.

## Phase 5: Verification and learning (size M)

Build:

- Trace review queue. John annotates the first upstream failure in free text before any metric is written (error discovery before evals).
- 20 golden tasks on a fixture repo with automatic pass criteria. Manual trigger first, weekly later. Regression gate before any change to a Bud charter, prompt or model.
- CI auto-fix on Buddy's own T0 and T1 PRs only, maximum 2 attempts.
- Skillify: when John runs the same kind of task twice, Buddy proposes a skill file as a PR.
- Weekly learning digest: what merged clean, what needed edits, proposed AGENTS.md changes as a PR.
- Buddy may not edit its own charter, policy, trust levels or soul directly. Self-improvement goes through reviewed PRs on T3 paths.

Track: merge-without-edit rate, rework rate, cost per merged PR, time to PR, nudge dismissal rate. Initial target to adjust after four weeks: at least half of T0 and T1 PRs merge without edits, zero T3 incidents.

Gate: eval report generated. One prompt is broken on purpose and the regression gate catches it.

## Phase 6: Isolation and privacy upgrade (size L)

Build:

- SandboxRunner. Compare Vercel Sandbox (app is already on Vercel), E2B and Daytona on egress allowlists, credential brokering, price and free credits. Pick one and justify in the PR.
- Egress allowlist: git host, package registries, the provider endpoint. Credential broker: the sandbox calls a Buddy-owned proxy that injects the key and enforces budget, so the key never enters the sandbox. The push and PR step moves to the control plane, after policy runs on the returned patch.
- Buddy Node: a small daemon on John's own machine or an always-on home box. Connects outbound to Supabase Realtime. Runs each task in a git worktree inside a container with no access to the home directory or global credentials. Uses John's installed Codex or Claude Code (plan sign-in, no API keys) and Ollama for P2 tasks. Only runs task kinds on its allowlist. Shows online or offline in the UI.
- P2 vault: finance and personal data readable only by Buds that run on local models. Policy blocks P2 from any cloud prompt.

Gate: from inside the sandbox an arbitrary domain is unreachable. An environment dump shows no provider key. Node offline leaves tasks queued with a clear status. A P2 test string never appears in cloud provider logs.

## Phase 7: More Buds (spec only until the Phase 5 gate passes)

| Bud | Job | Untrusted input | Sensitive data | External change | Verdict |
| --- | --- | --- | --- | --- | --- |
| Research | Web and filings through Firecrawl, cited summaries | Yes | No | No | OK |
| Writer | Essay and portfolio drafts in John's voice from his own notes | No | No | Drafts only | OK |
| Finance | Tracks John's portfolio and angel positions, local model only | No (news arrives as quoted summaries from Research) | Yes | No | OK |
| Chief of staff | Brief, triage, scheduling proposals | Later, when email connects | Later | Drafts only | Review before email access |

The Coding Bud itself holds A (issue and repo text), B (private code) and C (opens PRs). That breaks Rule of Two on paper. The accepted reasoning: a PR is a proposal, John's merge is the state change, main is protected, and Phase 6 removes the runner's write token.

## 9. Anti-goals

- No custom agent loop, no custom sandbox infrastructure.
- No multi-user, teams, or public skill marketplace.
- No auto-merge, no autonomous spending, no outbound email or messages without a tap.
- No WhatsApp or voice in this plan.
- No third-party skills or MCP servers by default.
- No new top-level screens beyond Today, Chat, Work, Code, Library, Settings.

## 10. Decisions for John (defaults apply unless changed before Phase 3)

- Harness: Codex by default. Alternative Claude Code. Free option: an open harness with Groq or Gemini keys, lower quality.
- Channels: PWA plus Telegram. Say no to Telegram to skip it.
- First target repo: proof-anchor.
- Private repo code on free model tiers: default no. Use only the harness account you already pay for, after checking its data-use setting.
- Merging: always John.

## Sources (read before relying on a claim)

- Claude Code loop, permissions, hooks, skills, subagents: Roan Brasil Monteiro, "The Claude Code Agentic Loop" (Medium, June 2026); Coursera "Claude Code Harness Engineering from Zero".
- Codex cloud tasks, AGENTS.md, approvals, permission profiles: OpenAI "Introducing Codex", developers.openai.com/codex/glossary, openai/codex-action docs.
- Devin: ai.engineer talks (Walden Yan, Charlie Meyer, Cognition); docs.devin.ai release notes; deployhq.com/guides/devin for merge-rate figures.
- Antigravity: developers.googleblog.com "Build with Google Antigravity"; ai.engineer talk by Kevin Hou.
- Codebuff and Freebuff: github.com/CodebuffAI/codebuff and github.com/CodebuffAI/freebuff.
- OpenClaw security: arXiv 2603.27517 and 2605.23330; Palo Alto Networks blog on OpenClaw risks.
- Personal agent comparison (Grok Bot, Muse, OpenClaw, Hermes): Upstash blog, 9 Oct 2026.
- Instinct: builtin.com explainer; top5apps.ai review; pjfp.com summary of the founder interview; cellcog.ai for the WhatsApp restriction note.
- Agent security patterns: Sophos, "Operating inside the lethal trifecta".
- Sandboxes: Upstash "AI Agent Sandbox Providers Compared 2026"; E2B and Vercel comparison pages.

## Offline implementation status (2026-12-23)

- Phase 5 gate: `npm run gate:regression` runs the 20 golden tasks and writes an eval report. `--break G01` breaks one prompt on purpose and exits 1. See `scripts/eval-report.mjs` and `test/eval-report.test.mjs`. Learning targets (half of T0/T1 merges clean, zero T3 incidents) are evaluated by `evaluateLearningTargets`.
- Phase 6: sandbox comparison, decision and gates are in `docs/phase6-isolation-privacy.md`. Offline policy: egress allowlist, env allowlist, credential broker, control-plane push and P2 routing in `src/lib/policy/sandbox.ts`; node status and queue rules in `src/lib/buddyNode.ts`; node registry migration and Settings status row. Live sandbox runs, credential proxy and Buddy Node are John's steps.
- Phase 7: spec only in `docs/phase7-more-buds.md`. No Buds are built or seeded here.

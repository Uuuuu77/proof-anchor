# BUDDY v7 Phase 6: Isolation and privacy upgrade

Status: offline decisions, policy helpers and specs are in this PR. Live sandbox
runs, the credential proxy and Buddy Node need John's accounts and a real host.
No custom sandbox infrastructure is built (anti-goal).

## SandboxRunner: compare and pick

Checked on 2026-12-23. Sources: Vercel Knowledge Base "Vercel Sandbox vs E2B"
and "Vercel Sandbox vs Daytona" (last updated 2026-12-16); Vercel Sandbox
pricing; e2b.dev/pricing; daytona.com/pricing and docs.

| | Vercel Sandbox | E2B | Daytona |
| --- | --- | --- | --- |
| Egress allowlist | Allow all, deny all, or domain and CIDR allow lists. Denied CIDRs win. Policy can change while the sandbox runs. | `allowInternetAccess: false`, or `allowOut` and `denyOut` lists. Allow rules win. `updateNetwork()` changes rules while running. | Block all, or allow listed domains and public IPv4 CIDRs (128 entries). IPv6 and private ranges not supported. Change while running. |
| Credential brokering | Built in: rules on allowed domains match path, method, query and headers. Firewall injects the secret. | Secrets in public beta: injected as HTTPS headers, matched by host only. | Secrets held as placeholder tokens; an outbound proxy swaps the real value on HTTPS requests to the secret's domains. |
| Price (list, 2026-12-23) | Hobby free: 5 active CPU-hours and 420 GB-hours per month. Pro: $0.128 per active CPU-hour, $0.0212 per GB-hour (iad1). | $0.0504 per vCPU-hour, $0.0162 per GiB-hour, disk free. | $0.0504 per vCPU-hour, $0.0162 per GiB-hour. |
| Free credits or plan | Hobby free, hard pause when over quota. Pro has a $20 monthly credit. | Hobby $0 with a one-time $100 credit, 10 sandboxes, 1-hour sessions. Pro $150/month, 24-hour sessions. | Starter $0 with $200 free compute ($100 add a card + $100 verify email), 24-hour sessions. |

**Pick: Vercel Sandbox.**

Why:

1. The app and account are already on Vercel. It needs no new vendor, account or
   billing relationship, and auth uses the project's Vercel OIDC token.
2. Its firewall has request-level credential rules that match path, method,
   query and headers. That matches the Buddy-owned credential broker better
   than host-only injection.
3. Egress rules can change while the sandbox runs. A task can start with no
   egress and gain only the hosts the plan allows.
4. The Hobby free allowance fits the first target repo and low task volume. The
   daily model budget stays in the proxy.
5. Per-hour CPU cost is higher than E2B and Daytona. If volume grows past the
   free allowance, re-check E2B or Daytona before upgrading.

## Build

### Egress allowlist

`src/lib/policy/sandbox.ts` holds the list: the app host for the broker
(`proof-anchor.vercel.app`, `BUDDY_APP_HOST`), git hosts (`github.com`,
`api.github.com`, `codeload.github.com`), package registries
(`registry.npmjs.org`, `registry.yarnpkg.com`, `pypi.org`,
`files.pythonhosted.org`), and the provider endpoints (`api.groq.com`,
`generativelanguage.googleapis.com`). Every other host, plain HTTP, private
addresses and metadata addresses are denied.

### Credential broker

The sandbox calls a Buddy-owned proxy route, `POST /api/buddy/broker`, with a
broker token (`BUDDY_BROKER_TOKEN`), not a provider key. The route reads the
kill switch, daily budget and today's spend from the database, then calls
`checkProviderBroker` to check the provider, the exact provider host, the data
class and the budget. The provider key is read from server env
(`GROQ_API_KEY` / `GOOGLE_AI_API_KEY`) and injected as the header
(`Authorization` for Groq, `x-goog-api-key` for Google). The response is
scrubbed for the key before it returns to the sandbox. The cost estimate is
server-side only (`ESTIMATED_CALL_USD`), so a sandbox cannot set the cost to
zero by sending `estimatedUsd`. After a successful provider call, the route
records that estimate as a `broker_call` event in `buddy_task_events`. The chat
gateway reads and writes the same `buddy_task_events` ledger, so broker calls
and chat calls count toward one daily budget. If the spend write fails, both
paths fail closed: the broker returns 503, and the chat gateway returns 503
and withholds the model reply. The sandbox environment
is built from an allowlist (`buildSandboxEnv`), so an environment dump has no
provider key or database secret.

Set `BUDDY_BROKER_TOKEN` as a long random value in Vercel and in the sandbox
env. It only allows broker calls and never grants provider keys.

### Sandbox runner adapter

`src/lib/sandboxRunner.ts` builds each Vercel Sandbox start spec from the same
allowlists: `egress.allowedHosts` is `SANDBOX_EGRESS_HOSTS` with plain http
blocked, and `env` comes from `buildSandboxEnv`, which includes
`BUDDY_BROKER_TOKEN` but no provider key or database secret. Model calls go to
`https://proof-anchor.vercel.app/api/buddy/broker` with the
`x-buddy-broker-token` header. The adapter does not send `estimatedUsd`, so the
broker sets the cost. P2 data, wrong provider hosts and broker URLs outside the
egress allowlist are denied before a sandbox starts. The sandbox is always
stopped after the call. Offline tests use a fake runner client and fetch.

### Control-plane push

The sandbox never pushes or opens a PR (`sandboxCanPerform`). The control plane
runs policy on the returned patch (`planControlPlanePush`) and pushes only
after policy passes. The runner's git write token stays out of the sandbox.

### Buddy Node

A small daemon on John's machine or always-on home box:

- Connects outbound to Supabase Realtime. No inbound port.
- Runs each task in a git worktree inside a container. No home directory and no
  global credentials are mounted.
- Uses John's installed Codex or Claude Code with plan sign-in (no API keys),
  and Ollama for P2 tasks.
- Runs only task kinds on its allowlist (`queueDecision`).
- Heartbeats `last_seen_at` on `buddy_nodes`; the UI Settings panel shows online
  or offline. When the node is offline, tasks stay in status `queued` with a
  clear reason.

### P2 vault

Policy blocks P2 from any cloud prompt (`routePrompt`). P2 data goes only to a
local model, and the P2 vault is readable only by runs that use local models.

## Gates

| Gate | Offline evidence in this PR | Live step for John |
| --- | --- | --- |
| From inside the sandbox an arbitrary domain is unreachable. | Egress allowlist test rejects example.com, evil.example and metadata addresses. | Run the allowlist on a real Vercel Sandbox and try `curl https://example.com`. |
| An environment dump shows no provider key. | `buildSandboxEnv` test with provider, database and GitHub secrets. | Run `env` inside a live sandbox and confirm no key. |
| Node offline leaves tasks queued with a clear status. | `nodeStatus` and `queueDecision` tests; UI row and `queued` status migration. | Apply migration, start the node daemon, stop it, and check a task stays queued. |
| A P2 test string never appears in cloud provider logs. | `routePrompt` blocks P2 to cloud before any prompt payload exists. | Send a P2 test string locally and check cloud provider logs show nothing. |

## Live steps for John

1. Apply `supabase/migrations/20261223090000_buddy_v7_phase6_node_status.sql`
   (`supabase db push` or the SQL editor) and run the two verification queries.
2. Enable Vercel Sandbox on the project, add the `@vercel/sandbox` SDK, and
   connect the runner client port in `src/lib/sandboxRunner.ts` to the SDK.
3. Set `BUDDY_BROKER_TOKEN`, `GROQ_API_KEY` and `GOOGLE_AI_API_KEY` in Vercel
   (server only). The app host (`proof-anchor.vercel.app`) is in the sandbox
   egress allowlist, so the sandbox can reach `/api/buddy/broker`.
4. Set up Buddy Node on the home machine with Codex or Claude Code plan sign-in
   and Ollama. Then run the four live gate checks above.

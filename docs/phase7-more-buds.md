# BUDDY v7 Phase 7: More Buds (spec only)

Status: spec only. Do not build or seed these Buds in this PR. Build starts only
after the Phase 5 PR is merged and the live gate is checked.

| Bud | Job | Untrusted input | Sensitive data | External change | Verdict |
| --- | --- | --- | --- | --- | --- |
| Research | Web and filings through Firecrawl, cited summaries | Yes | No | No | OK |
| Writer | Essay and portfolio drafts in John's voice from his own notes | No | No | Drafts only | OK |
| Finance | Tracks John's portfolio and angel positions, local model only | No (news arrives as quoted summaries from Research) | Yes | No | OK |
| Chief of staff | Brief, triage, scheduling proposals | Later, when email connects | Later | Drafts only | Review before email access |

## Rule of Two

The Coding Bud holds A (issue and repo text), B (private code) and C (opens
PRs). That breaks Rule of Two on paper. Accepted reasoning: a PR is a proposal,
John's merge is the state change, main is protected, and Phase 6 removes the
runner's write token.

## Notes per Bud

- **Research**: A + no B + no C. Firecrawl output is untrusted input. It returns
  cited summaries only. It never writes files or opens PRs.
- **Writer**: no A + no B + drafts only. Reads John's notes and writes drafts
  for John to approve. No publishing.
- **Finance**: no A + B + no C. P2 data stays on a local model. Research news
  enters only as quoted summaries, so untrusted text does not reach the P2
  vault or a cloud prompt.
- **Chief of staff**: drafts only until email connects. Review again before any
  email access because email adds both untrusted input and sensitive data.

## Anti-goals that still apply

No custom agent loop, no custom sandbox infrastructure, no multi-user or public
skill marketplace, no auto-merge, no autonomous spending, no outbound email or
messages without a tap, no WhatsApp or voice, no third-party skills or MCP
servers by default, and no new top-level screens beyond Today, Chat, Work,
Code, Library and Settings.

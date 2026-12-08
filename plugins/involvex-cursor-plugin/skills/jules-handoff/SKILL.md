---
name: jules-handoff
description: >-
  Hand a well-scoped coding task to Google Jules (Gemini async agent, ~15 free
  sessions/day through end of 2026). Use when Cursor/GrokBot should give work
  away instead of doing it locally, or when the user asks to send a task to Jules.
---

# Jules handoff

Jules is Google’s asynchronous coding agent. It works on a connected GitHub repo in the cloud, opens its own PRs, and does not need Cursor to babysit. OpenCode PR babysit still owns only PRs that **this** Cursor session creates with `gh pr create`.

Sunset: Jules winds down **2026-12-31** (read-only earlier). Prefer it while free sessions remain.

## When to hand off

Hand off when **all** of these hold:

- The task is well-scoped and tedious (tests, docs, boilerplate, isolated fix).
- The target repo appears in `jules remote list --repo`.
- Soft daily cap not exhausted (`INVOLVEX_JULES_DAILY_CAP`, default 15).
- Not a hard stop: secrets, paid services, force-push, public posting, money-charging deploys.

Do **not** hand off interactive debugging, unclear requirements, or work that must stay in this Cursor turn.

## How

Prefer the plugin wrapper (resolves `owner/repo`, soft cap, notify, logging):

```powershell
node "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin\scripts\jules-handoff.mjs" --prompt "Add unit tests for the parser edge cases"
```

Or with an explicit repo:

```powershell
node "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin\scripts\jules-handoff.mjs" --repo owner/name --prompt "…"
```

Raw CLI is fine when PATH has Jules:

```bash
jules new --repo owner/name "same prompt"
```

## After handoff

1. Report the repo and any session id from the output.
2. **Stop** watching that task — Jules owns it and will open/assign a PR.
3. Continue other local work. Do not poll `jules remote list --session` in a loop unless the user asks.

## Opt out

Set `INVOLVEX_JULES=off` in `~/.config/involvex/notify.env`.

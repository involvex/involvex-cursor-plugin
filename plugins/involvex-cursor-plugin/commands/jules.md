---
name: jules
description: Hand the given task to Google Jules on the current (or named) GitHub repo
---

# Jules

Hand `$ARGUMENTS` to Google Jules (async Gemini coding agent). Do not implement the task locally in this turn.

## Steps

1. If `$ARGUMENTS` is empty, ask for a short task prompt and stop.
2. Confirm the target is a GitHub checkout Jules can see (`jules remote list --repo` includes it, or pass `--repo owner/name` when the user named one).
3. Run the plugin wrapper (preferred — soft daily cap + notify):

```powershell
node "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin\scripts\jules-handoff.mjs" --prompt "$ARGUMENTS"
```

On macOS/Linux, use `~/.cursor/plugins/local/involvex-cursor-plugin/scripts/jules-handoff.mjs`. If the user named a repo, add `--repo owner/name`. Pass the prompt as one literal argument — no shell expansion of the task text.

4. Report success (repo, session id if printed, remaining soft-cap usage) or the error. Do not retry on daily-cap or “repo not connected” without asking.
5. Stop. Do not wait for Jules, pull the session, or watch CI for Jules’s PR unless the user asks.

## Notes

- Jules opens its own PRs; OpenCode babysit is only for Cursor-created `gh pr create` PRs.
- Opt out: `INVOLVEX_JULES=off` in `~/.config/involvex/notify.env`.
- Product sunset: 2026-12-31.

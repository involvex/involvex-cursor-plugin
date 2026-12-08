# Involvex Cursor Plugin

Personal engineering kit for Cursor: coding standards, autonomous roadmap shipping, OpenCode PR babysit, Jules task handoff, explore→build factory, portable `AGENTS.md` for OpenCode handoff, notify-to-self on agent stop, slash commands, and safety hooks.

Requires **Node.js** on `PATH` for hook scripts. Google Chat notify also needs `gws` on `PATH`. PR babysit needs `opencode` on `PATH` and the always-on OpenCode service. Jules handoff needs the `jules` CLI (`npm i -g @google/jules`) on `PATH` (or under `~/.bun/bin`).

## Install locally

From this repository, link the plugin into Cursor's local plugin directory, then reload the window.

**PowerShell (Windows):**

```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.cursor\plugins\local" | Out-Null
New-Item -ItemType Junction -Force `
  -Path "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin" `
  -Target "D:\repos\cursor\involvex-cursor-plugin\plugins\involvex-cursor-plugin"
```

**Bash (macOS / Linux):**

```bash
mkdir -p ~/.cursor/plugins/local
ln -sfn /path/to/involvex-cursor-plugin/plugins/involvex-cursor-plugin \
  ~/.cursor/plugins/local/involvex-cursor-plugin
```

Then run **Developer: Reload Window** and confirm components under **Customize**.

### Hooks must also be installed as user hooks

Cursor’s Customize panel can list plugin hooks while the Hooks Service only **executes** hooks from:

- `~/.cursor/hooks.json` (user), and/or
- `<repo>/.cursor/hooks.json` (project)

If those are empty, notify / babysit never run (log shows `Loaded 0 user hook(s)`). Install once:

```powershell
node "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin\scripts\install-user-hooks.mjs"
```

Reload the window. Hooks output should show a non-zero user hook count. Debug notify: `~/.config/involvex/notify-hook.log`.

## Portable `AGENTS.md` (Cursor ↔ OpenCode)

Keep a root `AGENTS.md` so you can leave Cursor Premium and continue in OpenCode or a CLI without re-explaining the repo.

Sections:

- Commands, Layout, Conventions, Gotchas
- Current work (point at `ROADMAP.md` when present)
- Learned preferences / Learned workspace facts

The always-on `agents-md` rule and `sync-agents-md` skill keep it updated after real discoveries. Plain Markdown only (no Cursor frontmatter). Optional one-line `CLAUDE.md` with `@AGENTS.md` for Claude Code.

## Factory loop (`/factory`)

```text
explorer (readonly brief) → builder (implement + verify) → sync AGENTS.md → optional /ship
```

1. Run `/factory` with a goal (or match it to the next `ROADMAP.md` Now item).
2. **explorer** maps the codebase and returns a Build brief.
3. A `subagentStop` hook may continue **once** into **builder**.
4. Sync `AGENTS.md`, then stop (or finish one roadmap ship).

One explore + one build per invocation. No open-ended agent farms.

## Autonomous shipping (`/ship`)

Opt in with a root `ROADMAP.md`:

```markdown
# Roadmap

## Now
- [ ] short, shippable item

## Later
- [ ] not this session

## Done
- [x] finished item
```

`/ship` implements the next Now item, verifies, commits, pushes, opens a PR, updates the roadmap, and stops. Without `ROADMAP.md`, the agent asks before commit/push.

### Hard stops

Paid services, ads, new API keys, money-charging deploys, force-push / history rewrite, foreign branch deletes, secrets, and any post outside the repo. `SHARE.md` is a draft only. Notify-to-self (Google Chat / Telegram hook below) is allowed.

## Notify-to-self (stop hook)

When an agent turn finishes (or needs input), `scripts/notify.mjs` can ping you. No Cursor Google Chat plugin required — uses `gws chat +send` or Telegram.

**Setup (Google Chat):**

1. Chat API enabled + **Configuration** filled (app name/avatar) on the same GCP project as `gws`.
2. OAuth scopes include `chat.spaces.readonly` and `chat.messages` (`gws auth login --scopes …`). If list/send returns 403 after re-login, delete `%USERPROFILE%\.config\gws\token_cache.json`.
3. Create a space (e.g. “Cursor updates”) and note its id (`spaces/…` from `gws chat spaces list`).
4. Copy `notify.env.example` to `~/.config/involvex/notify.env`:

```env
INVOLVEX_NOTIFY=auto
INVOLVEX_GWS_CHAT_SPACE=spaces/AAQAiK8Oa3Q
```

Smoke test (writes to your space — run yourself):

```powershell
gws chat +send --space spaces/AAQAiK8Oa3Q --text "notify test"
```

**Telegram fallback:** set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in the same file (`INVOLVEX_NOTIFY=telegram` to force).

`auto` prefers Google Chat when `INVOLVEX_GWS_CHAT_SPACE` is set, else Telegram. `off` disables.

## PR babysit (OpenCode on your always-on service)

After a successful `gh pr create`, hooks hand the PR to OpenCode so Cursor can move on:

1. `afterShellExecution` → `mark-pr.mjs` stores the PR URL.
2. `stop` → `spawn-pr-babysit.mjs` detaches:

```text
opencode api --server http://127.0.0.1:4000 POST /api/session …
opencode api …/prompt   # fire-and-forget on the always-on service
```

No detached `opencode run` (those failed with missing `OPENCODE_PASSWORD` and left dead terminals). The hook reads `opencode service get password` into the env for Basic auth.

OpenCode uses `gh` to watch checks, read failing logs, fix, and `git push` (never force). After two failed fix rounds it comments `@cursor …` on the PR and stops.

Requires `opencode` on `PATH` and the background service (`opencode service status`). Opt out with `INVOLVEX_PR_BABYSIT=off` in `notify.env`. Logs: `~/.config/involvex/babysit/logs/spawn.log`.

Babysit does **not** write `.opencode/` into repos. Push allow is appended once to `~/.config/opencode/opencode.json` (force-push still denied). Leftover `_involvexBabysit` project configs are removed on the next babysit for that cwd; you can also delete those folders yourself.

## Jules task handoff (`/jules`)

When Cursor/GrokBot should **give away** a well-scoped task (not babysit a Cursor PR), hand it to [Jules](https://jules.google) (Gemini async agent, ~15 free sessions/day). Jules opens its own PRs; OpenCode babysit stays limited to PRs this Cursor session creates with `gh pr create`.

```powershell
node "$env:USERPROFILE\.cursor\plugins\local\involvex-cursor-plugin\scripts\jules-handoff.mjs" --prompt "Add unit tests for the parser"
# or: jules new --repo owner/name "same prompt"
```

- Resolves `owner/repo` from `--repo` or `git remote get-url origin`.
- Soft daily cap in `~/.config/involvex/jules/usage.json` (`INVOLVEX_JULES_DAILY_CAP`, default 15).
- Preflight: if `jules remote list --repo` works and the target is missing, fails clearly (repo list cached 1h under `~/.config/involvex/jules/repos-cache.json`).
- Never writes `.jules/` (or any config) into the working tree.
- `afterShellExecution` → `mark-jules.mjs` pings notify-to-self when `jules new` / the wrapper runs.
- Opt out: `INVOLVEX_JULES=off`. Product sunset: **2026-12-31**.

## Cloud Use (`/cloud-use`)

Commits and pushes the current branch, then starts a separate cloud agent with `grok cloud send` (grok CLI 2.0+). That agent builds and clicks through the changed UI with computer use, fixes failures, and opens a PR. The local session does not run computer use and does not wait for the cloud run. Extra text after the command is forwarded as a literal `$ARGUMENTS` value. `grok --version` is checked before the commit; if grok is missing or older than 2.0, run `grok update` and nothing is pushed. A failed push, a secret in the commits about to be published, or a cloud run already active on the same branch stops the command.

## Components

### Rules

| Rule | Behavior |
| --- | --- |
| `coding-standards` | Always on: small focused changes |
| `ship-roadmap` | Always on: autonomous loop when shipping `ROADMAP.md` |
| `jules-handoff` | Always on: when to give scoped tasks to Jules |
| `agents-md` | Always on: keep portable `AGENTS.md` current |
| `review-checklist` | Agent-decided review checklist |
| `conventional-commits` | Commit format; push allowed while shipping a roadmap item |
| `tests` | Applies when editing test files |

### Skills

| Skill | Use when |
| --- | --- |
| `factory-loop` | Explore → build orchestration |
| `jules-handoff` | Hand a scoped task to Google Jules |
| `sync-agents-md` | Create/update portable `AGENTS.md` |
| `ship-roadmap` | Ship the next Now item end-to-end |
| `hobby-share` | Free no-budget share draft |
| `code-reviewer` | Review a change set |
| `conventional-commit` | Create a conventional commit |
| `release-batch` | Plan the next batch |
| `verify-change` | Run the narrowest project checks |

### Agents

| Agent | Role |
| --- | --- |
| `explorer` | Readonly map + Build brief |
| `builder` | Implement from a brief |
| `reviewer` | Readonly general review |
| `security-reviewer` | Readonly security review |
| `tester` | Writes and runs tests |

### Commands

| Command | Action |
| --- | --- |
| `/factory` | Explore → build → sync `AGENTS.md` (optional ship) |
| `/ship` | Ship the next `ROADMAP.md` Now item |
| `/jules` | Hand `$ARGUMENTS` to Google Jules on the current repo |
| `/cloud-use` | Commit, push, then start a cloud agent for computer-use testing |
| `/conventional-commit` | Conventional commit |
| `/next-feature-batch` | Propose next release batch |
| `/deploy-staging` | Deploy only after confirmation |

### Hooks

| Event | Behavior |
| --- | --- |
| `afterFileEdit` | Format with workspace Prettier when available |
| `beforeShellExecution` | Allow by default; set `INVOLVEX_GATE_SHELL=ask` to confirm force-push / hard reset / `rm -rf` |
| `beforeReadFile` | Block secret-looking file reads |
| `afterShellExecution` | Mark PR URL after `gh pr create` for babysit; notify on `jules new` |
| `stop` | Ship follow-up; notify-to-self; spawn OpenCode PR babysit |
| `subagentStop` | One follow-up: explorer → builder during factory |

## MCP

Empty by default:

```json
{ "mcpServers": {} }
```

Add real servers later with `${VAR}` placeholders and a matching `variables` schema in `plugin.json`. Never commit secrets.

## Version

`0.7.0`

## License

MIT

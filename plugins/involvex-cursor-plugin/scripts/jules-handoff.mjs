#!/usr/bin/env node
/**
 * CLI wrapper: hand a scoped task to Jules without writing into the repo.
 *
 * Usage:
 *   node jules-handoff.mjs --prompt "write unit tests"
 *   node jules-handoff.mjs --repo owner/name --prompt "…"
 *   node jules-handoff.mjs --cwd D:/repos/foo --prompt "…"
 *   echo "task text" | node jules-handoff.mjs
 *
 * Flags: --prompt, --repo, --cwd, --parallel, --no-notify, --json
 * Exit 0 on success, 1 on failure, 2 on usage.
 */
import {
  getDailyUsage,
  julesEnabled,
  loadNotifyEnv,
  sendNotify,
  spawnJules,
} from "./lib/jules.mjs";

async function readStdin() {
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}

function parseArgs(argv) {
  const out = {
    prompt: null,
    repo: null,
    cwd: null,
    parallel: 1,
    notify: true,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--prompt" || arg === "-p") {
      out.prompt = argv[++i] || "";
      continue;
    }
    if (arg === "--repo" || arg === "-r") {
      out.repo = argv[++i] || "";
      continue;
    }
    if (arg === "--cwd") {
      out.cwd = argv[++i] || "";
      continue;
    }
    if (arg === "--parallel") {
      out.parallel = Number.parseInt(argv[++i] || "1", 10) || 1;
      continue;
    }
    if (arg === "--no-notify") {
      out.notify = false;
      continue;
    }
    if (arg === "--json") {
      out.json = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      out.help = true;
      continue;
    }
    if (!arg.startsWith("-") && !out.prompt) {
      out.prompt = arg;
      continue;
    }
  }
  return out;
}

function printHelp() {
  console.log(`Hand a task to Jules (Gemini async coding agent).

Usage:
  node jules-handoff.mjs --prompt "write unit tests"
  node jules-handoff.mjs --repo owner/name --prompt "…"
  echo "task" | node jules-handoff.mjs

Options:
  --prompt, -p   Task text (required unless piped on stdin)
  --repo, -r     owner/name (default: git origin of --cwd / cwd)
  --cwd          Working directory for git remote lookup
  --parallel     1-5 parallel Jules sessions (default 1)
  --no-notify    Skip Google Chat / Telegram ping
  --json         Print machine-readable JSON
  --help         Show this help

Env (~/.config/involvex/notify.env):
  INVOLVEX_JULES=auto|off
  INVOLVEX_JULES_DAILY_CAP=15
`);
}

async function main() {
  loadNotifyEnv();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (!julesEnabled()) {
    const payload = {
      ok: false,
      error: "Jules handoff disabled (INVOLVEX_JULES=off)",
      usage: getDailyUsage(),
    };
    if (args.json) {
      console.log(JSON.stringify(payload));
    } else {
      console.error(payload.error);
    }
    process.exit(1);
  }

  let prompt = args.prompt;
  if (!prompt) {
    prompt = await readStdin();
  }
  if (!prompt) {
    console.error("Missing --prompt (or pipe task text on stdin). See --help.");
    process.exit(2);
  }

  const result = spawnJules({
    prompt,
    repo: args.repo,
    cwd: args.cwd || process.cwd(),
    parallel: args.parallel,
  });

  if (result.ok && args.notify) {
    const session = result.sessionId ? ` session ${result.sessionId}` : "";
    const usage = result.usage
      ? ` (${result.usage.count}/${result.usage.cap} today)`
      : "";
    const text = `[Jules] handed off · ${result.repo}${session}${usage}\n\n${String(prompt).slice(0, 800)}`;
    const notify = await sendNotify(text);
    result.notify = notify;
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    const session = result.sessionId ? ` session=${result.sessionId}` : "";
    const usage = result.usage
      ? ` usage=${result.usage.count}/${result.usage.cap}`
      : "";
    console.log(`ok repo=${result.repo}${session}${usage}`);
    if (result.stdout) {
      console.log(result.stdout);
    }
  } else {
    console.error(result.error || "jules handoff failed");
    if (result.stderr) {
      console.error(result.stderr);
    }
  }

  process.exit(result.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(String(err?.message || err));
  process.exit(1);
});

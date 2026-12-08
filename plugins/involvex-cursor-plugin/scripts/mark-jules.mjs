#!/usr/bin/env node
/**
 * afterShellExecution: when an agent runs `jules new` (or the handoff wrapper),
 * ping notify-to-self. Always exit 0. Empty stdout.
 *
 * Soft daily usage is recorded only for raw `jules new` (wrapper already records).
 */
import {
  julesEnabled,
  loadNotifyEnv,
  logLine,
  parseGithubRepo,
  parseSessionId,
  recordSession,
  resolveRepo,
  sendNotify,
} from "./lib/jules.mjs";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function extractPrompt(command) {
  const text = String(command || "");
  // Prefer --prompt / -p from the wrapper.
  const flag = text.match(/(?:--prompt|-p)\s+("([^"]*)"|'([^']*)'|(\S+))/i);
  if (flag) {
    return flag[2] || flag[3] || flag[4] || "";
  }
  // jules new [--repo …] [--parallel N] "prompt"
  const jules = text.match(
    /\bjules(?:\.exe)?\s+new\b[\s\S]*?(?:--repo\s+\S+\s+)?(?:--parallel\s+\d+\s+)?("([^"]*)"|'([^']*)'|(\S+))\s*$/i,
  );
  if (jules) {
    return jules[2] || jules[3] || jules[4] || "";
  }
  return "";
}

function extractRepoFromCommand(command) {
  const text = String(command || "");
  const flag = text.match(/--repo(?:\s+|=)([^\s"']+)/i);
  if (flag) {
    return parseGithubRepo(flag[1]);
  }
  return null;
}

function isHandoffWrapper(command) {
  return /jules-handoff\.mjs\b/i.test(String(command || ""));
}

function isJulesNew(command) {
  return /\bjules(?:\.exe)?\s+new\b/i.test(String(command || ""));
}

async function main() {
  loadNotifyEnv();
  if (!julesEnabled()) {
    process.exit(0);
  }

  let input = {};
  try {
    const raw = await readStdin();
    if (raw.trim()) {
      input = JSON.parse(raw);
    }
  } catch {
    process.exit(0);
  }

  const command = String(input.command || "");
  if (!isJulesNew(command) && !isHandoffWrapper(command)) {
    process.exit(0);
  }

  const output = String(input.output || "");
  // Treat non-zero looking failures as skip when status is present.
  if (/\bexit(?:ed)?\s+(?:code\s+)?[1-9]\d*\b/i.test(output) && !parseSessionId(output)) {
    logLine(`mark skip fail-looking command=${command.slice(0, 120)}`);
    process.exit(0);
  }

  const cwd =
    input.cwd ||
    (Array.isArray(input.workspace_roots) ? input.workspace_roots[0] : null);
  const repo =
    extractRepoFromCommand(command) || resolveRepo({ cwd }) || "unknown/repo";
  const prompt = extractPrompt(command);
  const sessionId = parseSessionId(output);
  const fromWrapper = isHandoffWrapper(command);

  if (!fromWrapper && isJulesNew(command)) {
    try {
      recordSession({
        repo,
        prompt,
        sessionId,
        source: "shell",
      });
    } catch {
      // ignore
    }
  }

  // Wrapper already notifies; avoid a duplicate Chat/Telegram ping.
  if (fromWrapper) {
    logLine(
      `mark repo=${repo} wrapper=true skip-notify session=${sessionId || "?"}`,
    );
    process.exit(0);
  }

  const session = sessionId ? ` session ${sessionId}` : "";
  const preview = (prompt || output.slice(0, 200) || "(no prompt)").slice(0, 800);
  const text = `[Jules] session started · ${repo}${session}\n\n${preview}`;
  const notify = await sendNotify(text);
  logLine(
    `mark repo=${repo} wrapper=false notify=${notify.ok || notify.skipped} session=${sessionId || "?"}`,
  );
  process.exit(0);
}

main().catch(() => process.exit(0));

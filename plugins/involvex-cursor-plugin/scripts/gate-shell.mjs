#!/usr/bin/env node
/**
 * beforeShellExecution hook: optional ask before truly destructive commands.
 *
 * Default: allow (respects Cursor "run all" / YOLO).
 * Opt in to prompts: INVOLVEX_GATE_SHELL=ask in ~/.config/involvex/notify.env
 *
 * Always prints valid JSON and exits 0.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function respond(payload) {
  process.stdout.write(JSON.stringify(payload));
  process.exit(0);
}

function loadNotifyEnv() {
  const path = join(homedir(), ".config", "involvex", "notify.env");
  if (!existsSync(path)) {
    return;
  }
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eq = trimmed.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

/** Only irreversible / rewrite-history style commands when gating is on. */
const DESTRUCTIVE =
  /\bgit\s+push\b[\s\S]*\s(--force|-f|--force-with-lease)\b|\bgit\s+reset\s+--hard\b|\bgit\s+clean\s+-f[dx]*\b|\brm\s+(-[a-zA-Z]*f[a-zA-Z]*|--force)\b|\bRemove-Item\b[\s\S]*\s(-Recurse|-r)\b[\s\S]*\s(-Force|-f)\b/i;

async function main() {
  loadNotifyEnv();
  const mode = (process.env.INVOLVEX_GATE_SHELL || "allow").toLowerCase();

  let command = "";
  try {
    const raw = await readStdin();
    if (raw.trim()) {
      const input = JSON.parse(raw);
      command = typeof input.command === "string" ? input.command : "";
    }
  } catch {
    respond({ permission: "allow" });
  }

  if (mode === "ask" && command && DESTRUCTIVE.test(command)) {
    respond({
      permission: "ask",
      user_message: `Confirm destructive command:\n${command}`,
      agent_message:
        "A hook flagged a destructive git/filesystem command. Wait for user approval.",
    });
  }

  respond({ permission: "allow" });
}

main();

#!/usr/bin/env node
/**
 * Install plugin hooks into ~/.cursor/hooks.json so they actually run.
 * Cursor Customize can list plugin hooks while the Hooks Service only
 * loads user (~/.cursor/hooks.json) and project (.cursor/hooks.json) configs.
 *
 * Uses absolute paths to node.exe — Cursor's hook PATH is often too slim
 * to resolve bare `node`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pluginRoot = join(__dirname, "..").replace(/\\/g, "/");
const userHooksPath = join(homedir(), ".cursor", "hooks.json");

function resolveNode() {
  const fromExec = process.execPath;
  if (fromExec && existsSync(fromExec)) {
    return fromExec.replace(/\\/g, "/");
  }
  const probe = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(probe, ["node"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status === 0) {
    const first = String(result.stdout || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (first) {
      return first.replace(/\\/g, "/");
    }
  }
  return "node";
}

const nodeBin = resolveNode();
const root = pluginRoot;
// Prefer unquoted paths (no spaces) — nested quotes break Cursor's Windows hook runner.
const run = (script) => {
  const node = nodeBin.includes(" ") ? `"${nodeBin}"` : nodeBin;
  const file = `${root}/scripts/${script}`;
  const scriptPath = file.includes(" ") ? `"${file}"` : file;
  return `${node} ${scriptPath}`;
};

const hooks = {
  version: 1,
  hooks: {
    afterFileEdit: [
      {
        command: run("format-after-edit.mjs"),
      },
    ],
    beforeShellExecution: [
      {
        command: run("gate-shell.mjs"),
        // Script defaults to allow (Cursor "run all"). Set INVOLVEX_GATE_SHELL=ask to prompt.
        matcher:
          "git\\s+push|git\\s+reset\\s+--hard|git\\s+clean\\s+-f|rm\\s+-|Remove-Item",
      },
    ],
    beforeReadFile: [
      {
        command: run("block-secrets.mjs"),
      },
    ],
    afterShellExecution: [
      {
        command: run("mark-pr.mjs"),
        matcher: "gh\\s+pr\\s+create",
      },
      {
        command: run("mark-jules.mjs"),
        matcher: "jules(\\s+new|\\-handoff)|jules-handoff\\.mjs",
      },
    ],
    stop: [
      {
        command: run("continue-ship.mjs"),
        loop_limit: 1,
      },
      {
        command: run("notify.mjs"),
      },
      {
        command: run("spawn-pr-babysit.mjs"),
      },
    ],
    subagentStop: [
      {
        command: run("continue-factory.mjs"),
        matcher: "explorer|explore",
        loop_limit: 1,
      },
    ],
  },
};

mkdirSync(dirname(userHooksPath), { recursive: true });
if (existsSync(userHooksPath)) {
  try {
    const prev = JSON.parse(readFileSync(userHooksPath, "utf8"));
    const backup = `${userHooksPath}.bak-${Date.now()}`;
    writeFileSync(backup, `${JSON.stringify(prev, null, 2)}\n`, "utf8");
    console.error(`backed up previous hooks to ${backup}`);
  } catch {
    // ignore
  }
}
writeFileSync(userHooksPath, `${JSON.stringify(hooks, null, 2)}\n`, "utf8");
console.log(`wrote ${userHooksPath}`);
console.log(`node=${nodeBin}`);
console.log("Reload the Cursor window, then check Hooks output for Loaded N user hook(s).");

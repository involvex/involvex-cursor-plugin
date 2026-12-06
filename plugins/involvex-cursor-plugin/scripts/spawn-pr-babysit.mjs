#!/usr/bin/env node
/**
 * stop hook: hand pending PRs to the always-on OpenCode service via HTTP API.
 * No detached `opencode run` process (those crashed with missing password and
 * left dead terminals). Side-effect only — empty stdout. Always exit 0.
 */
import {
  alreadySpawned,
  appendBabysitLog,
  babysitEnabled,
  babysitModel,
  buildBabysitPrompt,
  cleanupOwnedRepoBabysitConfig,
  ensureGlobalBabysitPushAllow,
  injectOpenCodeServiceAuth,
  listPending,
  loadNotifyEnv,
  markSpawned,
  opencodeApi,
  parseModel,
  parsePrUrl,
  resolveOpenCodeServer,
  which,
} from "./lib/babysit.mjs";
import { boostPath } from "./lib/path-boost.mjs";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function preflight(server) {
  const info = opencodeApi(server, "GET /api/info");
  if (!info.ok) {
    const err = (info.stderr || info.stdout || "api info failed")
      .replace(/password[=:]\s*\S+/gi, "password=***")
      .slice(0, 200);
    appendBabysitLog(`preflight_fail server=${server} ${err}`);
    return false;
  }
  return true;
}

function enqueueBabysit({ prUrl, cwd, server }) {
  const parsed = parsePrUrl(prUrl);
  const title = parsed
    ? `babysit-${parsed.owner}-${parsed.repo}-${parsed.number}`
    : "babysit-pr";
  const prompt = buildBabysitPrompt({ prUrl, cwd });
  const model = parseModel(babysitModel());

  // Push allow lives in ~/.config/opencode (once), never in the repo `.opencode/`
  ensureGlobalBabysitPushAllow();
  if (cwd) {
    cleanupOwnedRepoBabysitConfig(cwd);
  }

  const body = {
    title,
    agent: "build",
    model: {
      id: model.id,
      providerID: model.providerID,
    },
  };
  if (cwd) {
    body.location = { directory: cwd };
  }

  const created = opencodeApi(server, "POST /api/session", body);
  if (!created.ok) {
    appendBabysitLog(
      `session_fail pr=${prUrl} ${(created.stderr || created.stdout || "").slice(0, 180)}`,
    );
    return false;
  }

  const session =
    created.json?.data || created.json || {};
  const sessionId = session.id || session.sessionID || session.sessionId;
  if (!sessionId || !String(sessionId).startsWith("ses")) {
    appendBabysitLog(`session_id_missing pr=${prUrl}`);
    return false;
  }

  // Ensure agent/model in case create ignored them
  opencodeApi(server, `POST /api/session/${sessionId}/agent`, {
    agent: "build",
  });
  opencodeApi(server, `POST /api/session/${sessionId}/model`, {
    model: { id: model.id, providerID: model.providerID },
  });

  const prompted = opencodeApi(server, `POST /api/session/${sessionId}/prompt`, {
    text: prompt,
    files: [],
  });
  if (!prompted.ok && prompted.status !== 0) {
    // 204 No Content is success for some clients; spawnSync status 0 is enough
    appendBabysitLog(
      `prompt_fail pr=${prUrl} session=${sessionId} ${(prompted.stderr || prompted.stdout || "").slice(0, 180)}`,
    );
    return false;
  }

  appendBabysitLog(`enqueued pr=${prUrl} session=${sessionId}`);
  return true;
}

async function main() {
  boostPath();
  loadNotifyEnv();
  if (!babysitEnabled()) {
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

  if (input.status && input.status !== "completed") {
    process.exit(0);
  }

  if (!which("opencode")) {
    appendBabysitLog("skip opencode_not_on_path");
    process.exit(0);
  }

  const server = resolveOpenCodeServer();
  if (!server) {
    process.exit(0);
  }

  if (!injectOpenCodeServiceAuth()) {
    appendBabysitLog(
      "skip no_service_password (opencode service get password / OPENCODE_PASSWORD)",
    );
    process.exit(0);
  }

  if (!preflight(server)) {
    process.exit(0);
  }

  const pending = listPending();
  for (const marker of pending) {
    if (!marker.prUrl || alreadySpawned(marker.prUrl)) {
      markSpawned(marker);
      continue;
    }
    try {
      const ok = enqueueBabysit({
        prUrl: marker.prUrl,
        cwd: marker.cwd,
        server,
      });
      if (ok) {
        markSpawned(marker);
      }
      // If enqueue failed, leave pending for a later stop retry
    } catch (err) {
      appendBabysitLog(`enqueue_throw ${String(err?.message || err).slice(0, 160)}`);
    }
  }

  process.exit(0);
}

main().catch(() => process.exit(0));

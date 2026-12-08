/**
 * Shared helpers for Jules task handoff (agent-initiated `jules new`).
 * State stays under ~/.config/involvex/jules — never writes into repos.
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { boostPath, resolveBin } from "./path-boost.mjs";

const REPO_RE = /^([\w.-]+)\/([\w.-]+)$/;

export function loadNotifyEnv() {
  const custom = process.env.INVOLVEX_NOTIFY_ENV;
  const candidates = [
    custom,
    join(homedir(), ".config", "involvex", "notify.env"),
    join(homedir(), ".involvex", "notify.env"),
  ].filter(Boolean);

  for (const path of candidates) {
    if (!existsSync(path)) {
      continue;
    }
    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue;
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
    break;
  }
}

export function julesEnabled() {
  const mode = (process.env.INVOLVEX_JULES || "auto").toLowerCase();
  return !(mode === "off" || mode === "0" || mode === "false");
}

export function julesDailyCap() {
  const raw = process.env.INVOLVEX_JULES_DAILY_CAP || "15";
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 15;
}

export function stateRoot() {
  return join(homedir(), ".config", "involvex", "jules");
}

export function logDir() {
  return join(stateRoot(), "logs");
}

function usagePath() {
  return join(stateRoot(), "usage.json");
}

export function logLine(line) {
  try {
    mkdirSync(logDir(), { recursive: true });
    appendFileSync(
      join(logDir(), "handoff.log"),
      `${new Date().toISOString()} ${line}\n`,
      "utf8",
    );
  } catch {
    // ignore
  }
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function readUsage() {
  const path = usagePath();
  if (!existsSync(path)) {
    return { date: todayKey(), count: 0, sessions: [] };
  }
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (data?.date !== todayKey()) {
      return { date: todayKey(), count: 0, sessions: [] };
    }
    return {
      date: data.date,
      count: Number(data.count) || 0,
      sessions: Array.isArray(data.sessions) ? data.sessions : [],
    };
  } catch {
    return { date: todayKey(), count: 0, sessions: [] };
  }
}

function writeUsage(usage) {
  mkdirSync(stateRoot(), { recursive: true });
  writeFileSync(usagePath(), `${JSON.stringify(usage, null, 2)}\n`, "utf8");
}

export function getDailyUsage() {
  const usage = readUsage();
  return {
    date: usage.date,
    count: usage.count,
    cap: julesDailyCap(),
    remaining: Math.max(0, julesDailyCap() - usage.count),
  };
}

export function recordSession({ repo, prompt, sessionId, source }) {
  const usage = readUsage();
  usage.count += 1;
  usage.sessions.push({
    at: new Date().toISOString(),
    repo: repo || null,
    sessionId: sessionId || null,
    source: source || "wrapper",
    promptPreview: String(prompt || "").slice(0, 120),
  });
  // Keep the file small.
  if (usage.sessions.length > 40) {
    usage.sessions = usage.sessions.slice(-40);
  }
  writeUsage(usage);
  return getDailyUsage();
}

/**
 * Normalize owner/repo from an explicit flag or git remote.
 */
export function resolveRepo({ repo, cwd } = {}) {
  if (repo) {
    const cleaned = String(repo).trim().replace(/\.git$/i, "");
    if (REPO_RE.test(cleaned)) {
      return cleaned;
    }
    const fromUrl = parseGithubRepo(cleaned);
    if (fromUrl) {
      return fromUrl;
    }
    return null;
  }

  boostPath();
  const git = resolveBin("git");
  const result = spawnSync(git, ["remote", "get-url", "origin"], {
    cwd: cwd || process.cwd(),
    encoding: "utf8",
    windowsHide: true,
    timeout: 15_000,
    env: process.env,
  });
  if (result.status !== 0) {
    return null;
  }
  return parseGithubRepo(String(result.stdout || "").trim());
}

export function parseGithubRepo(input) {
  if (!input) {
    return null;
  }
  const text = String(input).trim().replace(/\.git$/i, "");
  if (REPO_RE.test(text)) {
    return text;
  }
  const https = text.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com[/:]([\w.-]+)\/([\w.-]+)/i,
  );
  if (https) {
    return `${https[1]}/${https[2]}`;
  }
  const ssh = text.match(/git@github\.com:([\w.-]+)\/([\w.-]+)/i);
  if (ssh) {
    return `${ssh[1]}/${ssh[2]}`;
  }
  return null;
}

/**
 * Best-effort parse of a Jules session id from CLI output.
 */
export function parseSessionId(text) {
  if (!text) {
    return null;
  }
  const patterns = [
    /session(?:\s+id)?[:\s#]+(\d{4,})/i,
    /\b(?:created|started)\s+session\s+(\d{4,})/i,
    /\bjules\.google[^\s]*[/=](\d{4,})/i,
    /\bID[:\s]+(\d{4,})/i,
  ];
  for (const re of patterns) {
    const match = String(text).match(re);
    if (match) {
      return match[1];
    }
  }
  return null;
}

const REPO_CACHE_TTL_MS = 60 * 60 * 1000;

function repoCachePath() {
  return join(stateRoot(), "repos-cache.json");
}

function readRepoCache() {
  const path = repoCachePath();
  if (!existsSync(path)) {
    return null;
  }
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (!data?.fetchedAt || !Array.isArray(data.repos)) {
      return null;
    }
    if (Date.now() - Date.parse(data.fetchedAt) > REPO_CACHE_TTL_MS) {
      return null;
    }
    return data.repos.filter((line) => REPO_RE.test(String(line)));
  } catch {
    return null;
  }
}

function writeRepoCache(repos) {
  mkdirSync(stateRoot(), { recursive: true });
  writeFileSync(
    repoCachePath(),
    `${JSON.stringify({ fetchedAt: new Date().toISOString(), repos }, null, 2)}\n`,
    "utf8",
  );
}

/**
 * List connected Jules repos. Returns null when the CLI call fails
 * (offline / auth), so callers can skip the gate instead of blocking.
 * Results are cached for 1h under ~/.config/involvex/jules/repos-cache.json.
 */
export function listConnectedRepos({ refresh = false } = {}) {
  if (!refresh) {
    const cached = readRepoCache();
    if (cached) {
      return cached;
    }
  }

  boostPath();
  const jules = resolveBin("jules");
  const result = spawnSync(jules, ["remote", "list", "--repo"], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 90_000,
    env: process.env,
  });
  if (result.status !== 0) {
    return null;
  }
  const lines = String(result.stdout || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => REPO_RE.test(line));
  try {
    writeRepoCache(lines);
  } catch {
    // ignore cache write failures
  }
  return lines;
}

export function repoConnected(repo, connected) {
  if (!repo || !Array.isArray(connected)) {
    return null;
  }
  const needle = repo.toLowerCase();
  return connected.some((item) => item.toLowerCase() === needle);
}

/**
 * Create a Jules session. Does not write into the target repo.
 */
export function spawnJules({ prompt, repo, cwd, parallel = 1, skipCap = false } = {}) {
  loadNotifyEnv();
  boostPath();

  if (!julesEnabled()) {
    return { ok: false, error: "Jules handoff disabled (INVOLVEX_JULES=off)" };
  }

  const task = String(prompt || "").trim();
  if (!task) {
    return { ok: false, error: "Missing prompt" };
  }

  const resolved = resolveRepo({ repo, cwd });
  if (!resolved) {
    return {
      ok: false,
      error:
        "Could not resolve owner/repo (pass --repo owner/name or run inside a GitHub checkout)",
    };
  }

  const usage = getDailyUsage();
  if (!skipCap && usage.remaining <= 0) {
    return {
      ok: false,
      error: `Daily Jules soft cap reached (${usage.count}/${usage.cap} on ${usage.date})`,
      usage,
      repo: resolved,
    };
  }

  const connected = listConnectedRepos();
  if (Array.isArray(connected) && connected.length > 0) {
    if (!repoConnected(resolved, connected)) {
      return {
        ok: false,
        error: `Repo ${resolved} is not in jules remote list --repo`,
        repo: resolved,
      };
    }
  }

  const jules = resolveBin("jules");
  const args = ["new", "--repo", resolved];
  const n = Number.parseInt(String(parallel), 10);
  if (Number.isFinite(n) && n > 1) {
    args.push("--parallel", String(Math.min(5, n)));
  }
  args.push(task);

  logLine(`spawn repo=${resolved} jules=${jules} prompt=${JSON.stringify(task.slice(0, 160))}`);

  const result = spawnSync(jules, args, {
    cwd: cwd || process.cwd(),
    encoding: "utf8",
    windowsHide: true,
    timeout: 120_000,
    env: process.env,
  });

  const stdout = String(result.stdout || "").trim();
  const stderr = String(result.stderr || "").trim();
  const combined = [stdout, stderr].filter(Boolean).join("\n");
  const sessionId = parseSessionId(combined);

  if (result.status !== 0) {
    logLine(
      `fail repo=${resolved} status=${result.status} ${combined.slice(0, 400).replace(/\s+/g, " ")}`,
    );
    return {
      ok: false,
      error: (stderr || stdout || `jules new failed (${result.status})`).slice(0, 400),
      repo: resolved,
      stdout,
      stderr,
      usage: getDailyUsage(),
    };
  }

  const nextUsage = recordSession({
    repo: resolved,
    prompt: task,
    sessionId,
    source: "wrapper",
  });
  logLine(
    `ok repo=${resolved} session=${sessionId || "?"} usage=${nextUsage.count}/${nextUsage.cap}`,
  );

  return {
    ok: true,
    repo: resolved,
    sessionId,
    stdout,
    stderr,
    usage: nextUsage,
  };
}

export function resolveNotifyChannel() {
  const mode = (process.env.INVOLVEX_NOTIFY || "auto").toLowerCase();
  if (mode === "off" || mode === "0" || mode === "false") {
    return { channel: "off" };
  }

  const space =
    process.env.INVOLVEX_GWS_CHAT_SPACE || process.env.GWS_CHAT_SPACE || "";
  const token = process.env.TELEGRAM_BOT_TOKEN || "";
  const chatId = process.env.TELEGRAM_CHAT_ID || "";

  if (mode === "gws") {
    return space ? { channel: "gws", space } : { channel: "off" };
  }
  if (mode === "telegram") {
    return token && chatId
      ? { channel: "telegram", token, chatId }
      : { channel: "off" };
  }
  if (space) {
    return { channel: "gws", space };
  }
  if (token && chatId) {
    return { channel: "telegram", token, chatId };
  }
  return { channel: "off" };
}

export function sendNotifyText(text) {
  const target = resolveNotifyChannel();
  if (target.channel === "off") {
    return { ok: false, skipped: true, reason: "notify off" };
  }

  if (target.channel === "gws") {
    boostPath();
    const gws = resolveBin("gws");
    const result = spawnSync(
      gws,
      ["chat", "+send", "--space", target.space, "--text", text],
      {
        encoding: "utf8",
        windowsHide: true,
        timeout: 45_000,
        env: process.env,
      },
    );
    if (result.status === 0) {
      return { ok: true, channel: "gws" };
    }
    return {
      ok: false,
      channel: "gws",
      error: String(result.stderr || result.stdout || "gws failed").slice(0, 240),
    };
  }

  // telegram sync wrapper via child would need async; use spawn curl-less fetch in caller
  return { ok: false, channel: "telegram", async: true, token: target.token, chatId: target.chatId };
}

export async function sendNotify(text) {
  const sync = sendNotifyText(text);
  if (!sync.async) {
    return sync;
  }
  try {
    const url = `https://api.telegram.org/bot${sync.token}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: sync.chatId,
        text,
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      return { ok: false, channel: "telegram", error: `telegram HTTP ${res.status}` };
    }
    return { ok: true, channel: "telegram" };
  } catch (err) {
    return {
      ok: false,
      channel: "telegram",
      error: String(err?.message || err).slice(0, 240),
    };
  }
}

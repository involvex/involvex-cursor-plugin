/**
 * Cursor's hook process often has a slim PATH (no user bin dirs).
 * Prepend common Windows/user locations so node/gws/opencode/gh resolve.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export function boostPath() {
  const home = homedir();
  const extras = [
    join(home, ".local", "bin"),
    join(home, ".bun", "bin"),
    join(home, "AppData", "Local", ".nodejs"),
    join(home, "AppData", "Local", "Programs", "cursor", "resources", "app", "resources", "helpers"),
    join(home, "scoop", "shims"),
    "C:\\Program Files\\Git\\cmd",
    "C:\\Program Files\\GitHub CLI",
  ].filter((p) => existsSync(p));

  const current = process.env.Path || process.env.PATH || "";
  const merged = [...extras, ...current.split(delimiter).filter(Boolean)];
  const unique = [...new Set(merged)];
  const value = unique.join(delimiter);
  process.env.Path = value;
  process.env.PATH = value;
  return value;
}

export function resolveBin(name) {
  boostPath();
  const home = homedir();
  const candidates =
    process.platform === "win32"
      ? [
          join(home, ".local", "bin", `${name}.exe`),
          join(home, ".bun", "bin", `${name}.exe`),
          join(home, "AppData", "Local", ".nodejs", `${name}.exe`),
          join(home, "scoop", "shims", `${name}.exe`),
        ]
      : [
          join(home, ".local", "bin", name),
          join(home, ".bun", "bin", name),
        ];

  for (const path of candidates) {
    if (existsSync(path)) {
      return path;
    }
  }
  return name;
}

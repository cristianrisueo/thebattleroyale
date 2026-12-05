#!/usr/bin/env node
// Git- and glob-level gates for scripts/harness/hooks/task-completed.sh.
// Plain Node (no deps, no tsx) so it runs fast and from any checkout.
//
// Usage:
//   node gate.mjs files      --dir <repo> [--branch <ref>]   changed files vs main, one per line
//   node gate.mjs ownership  --dir <repo> [--branch <ref>] --role <role> --project <lead checkout>
//   node gate.mjs secrets    --dir <repo> [--branch <ref>]
//
// Without --branch the target is the checked-out worktree: commits since main
// plus uncommitted and untracked files. With --branch it is `main...<branch>`
// read from refs only (used when the branch is no longer checked out).
// Exit 0 = pass, 1 = violation (message on stdout), 3 = usage error.

import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (k) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const dir = opt("dir");
const branch = opt("branch");
if (!cmd || !dir) {
  console.log("usage: gate.mjs <files|ownership|secrets> --dir <repo> [--branch <ref>]");
  process.exit(3);
}

const git = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const lines = (s) => s.split("\n").map((l) => l.trim()).filter(Boolean);

/** Changed files vs main: [{ path, added }]. Deleted files count as changed (they need ownership too). */
function changedFiles() {
  const map = new Map();
  const put = (p, added) => map.set(p, { path: p, added: (map.get(p)?.added ?? false) || added });
  const range = branch ? `main...${branch}` : "main...HEAD";
  for (const l of lines(git("diff", "--name-status", "--no-renames", range))) {
    const [st, p] = l.split("\t");
    put(p, st === "A");
  }
  if (!branch) {
    for (const l of lines(git("diff", "--name-status", "--no-renames", "HEAD"))) {
      const [st, p] = l.split("\t");
      put(p, st === "A");
    }
    for (const p of lines(git("ls-files", "--others", "--exclude-standard"))) put(p, true);
  }
  return [...map.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** gitignore-ish glob: ** crosses directories, * and ? stay inside one segment. */
function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      if (glob[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}
const matches = (p, globs) => globs.some((g) => globToRegex(g).test(p));

function ownership() {
  const role = opt("role");
  const project = opt("project") ?? dir;
  const own = JSON.parse(readFileSync(join(project, "scripts/harness/ownership.json"), "utf8"));
  const spec = own.roles[role];
  if (!spec) {
    console.log(`Unknown role "${role}". Roles: ${Object.keys(own.roles).join(", ")}.`);
    process.exit(1);
  }
  // Tasks merged to main: commit subjects start with "BRLAB-<n>" (teammates prefix every commit).
  const merged = new Set(
    lines(execFileSync("git", ["-C", project, "log", "main", "--format=%s"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }))
      .map((s) => /^(BRLAB-\d+)\b/.exec(s)?.[1])
      .filter(Boolean),
  );
  const bad = [];
  for (const f of changedFiles()) {
    const p = f.path;
    if (p.startsWith("scripts/harness/") || p.startsWith(".claude/") || p === ".mcp.json") {
      bad.push(`${p}  (harness and Claude Code config belong to the lead)`);
      continue;
    }
    if (matches(p, spec.deny ?? [])) {
      bad.push(`${p}  (explicitly excluded from ${role})`);
      continue;
    }
    if (matches(p, spec.allow) || matches(p, own.shared)) continue;
    if (f.added && own.newScriptsUnder && p.startsWith(own.newScriptsUnder)) continue;
    const after = (spec.after ?? []).find((a) => matches(p, [a.glob]));
    if (after) {
      if (merged.has(after.task)) continue;
      bad.push(`${p}  (${role} may edit it only after ${after.task} is merged to main)`);
      continue;
    }
    bad.push(p);
  }
  if (bad.length) {
    console.log(
      `Files outside the ${role} ownership (scripts/harness/ownership.json):\n` +
        bad.map((b) => `  - ${b}`).join("\n") +
        `\nRevert them on your branch (git checkout main -- <path>, or git rm for new files), then message the lead to ask the owning role for the change.`,
    );
    process.exit(1);
  }
}

const SECRET_PATTERNS = [
  ["Anthropic key (sk-ant-)", /sk-ant-[A-Za-z0-9_-]{10,}/],
  ["OpenAI-style key (sk-)", /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ["Google API key (AIza)", /AIza[0-9A-Za-z_-]{35}/],
  ["xAI key (xai-)", /\bxai-[A-Za-z0-9_-]{20,}/],
  ["JWT-looking token", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

function secrets() {
  const hits = [];
  const files = changedFiles();
  for (const f of files) if (/(^|\/)\.env($|\.)/.test(f.path)) hits.push(`${f.path}: .env file in the change`);
  const scan = (path, text) => {
    for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) hits.push(`${path}: ${name}`);
  };
  // Added lines of the committed (and, for a worktree, uncommitted) diff.
  const diffs = [git("diff", "--no-color", "--unified=0", branch ? `main...${branch}` : "main...HEAD")];
  if (!branch) diffs.push(git("diff", "--no-color", "--unified=0", "HEAD"));
  for (const d of diffs) {
    let cur = "";
    const added = new Map();
    for (const l of d.split("\n")) {
      if (l.startsWith("+++ ")) cur = l.replace(/^\+\+\+ (b\/)?/, "");
      else if (l.startsWith("+") && cur) added.set(cur, (added.get(cur) ?? "") + l.slice(1) + "\n");
    }
    for (const [p, text] of added) scan(p, text);
  }
  if (!branch) {
    for (const p of lines(git("ls-files", "--others", "--exclude-standard"))) {
      try {
        const full = join(dir, p);
        if (statSync(full).size > 2 * 1024 * 1024) continue;
        scan(p, readFileSync(full, "utf8"));
      } catch {
        /* unreadable: skip */
      }
    }
  }
  const unique = [...new Set(hits)];
  if (unique.length) {
    // Never echo the matched value: file and pattern name only.
    console.log(
      `Possible secrets in the change (values not shown):\n${unique.map((h) => `  - ${h}`).join("\n")}\n` +
        `Remove them from every commit on the branch (rewrite the branch; a later commit that deletes the line is not enough) and never commit keys. Scripts read keys from the env vars in docs/OPERATIONS.md.`,
    );
    process.exit(1);
  }
}

if (cmd === "files") for (const f of changedFiles()) console.log(f.path);
else if (cmd === "ownership") ownership();
else if (cmd === "secrets") secrets();
else {
  console.log(`unknown command ${cmd}`);
  process.exit(3);
}

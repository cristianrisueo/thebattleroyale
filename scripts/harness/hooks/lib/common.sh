#!/usr/bin/env bash
# Shared helpers for the agent-teams hooks (TaskCreated, TaskCompleted, TeammateIdle).
#
# Hook contract (code.claude.com/docs/en/hooks): JSON on stdin; exit 0 = proceed;
# exit 2 = block (task not created / not completed / teammate keeps working) and
# stderr goes back to the agent. JSON on stdout with exit 0 for finer control.
#
# The hooks always run from the lead's checkout (CLAUDE_PROJECT_DIR), so a
# teammate cannot change the gates; they inspect the teammate's worktree.

set -uo pipefail

HB_HARNESS="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"   # scripts/harness
HB_PROJECT="$(cd "$HB_HARNESS/../.." && pwd)"                       # the lead's checkout
HB_LOGS="${BR_HARNESS_LOGS:-$HB_HARNESS/logs}"                    # override: smoke test
HB_STATE="$HB_LOGS/state"
mkdir -p "$HB_STATE"

HB_ROLES="engine lab-data game-ui lab-ui platform analyst"

# ---------- input ----------

# Reads the hook JSON from stdin into HB_* variables (parsed with node, no jq needed).
hb_read_input() {
  HB_INPUT="$(cat)"
  eval "$(printf '%s' "$HB_INPUT" | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      let j = {};
      try { j = JSON.parse(s || "{}"); } catch {}
      const q = (v) => "\x27" + String(v ?? "").replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
      const m = {
        HB_EVENT: j.hook_event_name, HB_TASK_ID: j.task_id, HB_SUBJECT: j.task_subject,
        HB_DESCRIPTION: j.task_description, HB_TEAMMATE: j.teammate_name, HB_TEAM: j.team_name,
        HB_SESSION: j.session_id, HB_CWD: j.cwd, HB_AGENT_ID: j.agent_id,
      };
      for (const [k, v] of Object.entries(m)) console.log(`${k}=${q(v)}`);
    });
  ')"
  HB_N=""
  if [[ $HB_SUBJECT =~ ^BRLAB-([0-9]+)([^0-9]|$) ]]; then HB_N="${BASH_REMATCH[1]}"; fi
}

hb_is_role() { [[ " $HB_ROLES " == *" $1 "* ]]; }

# ---------- agent directory and role ----------

# Sets HB_DIR (the agent's checkout), HB_BRANCH, HB_ROLE (role or "lead"),
# HB_BRANCH_N (task number in the branch) and HB_REF_BRANCH (set when the task's
# branch exists but is not checked out anywhere: gates then read refs only).
hb_resolve_agent() {
  HB_DIR="" HB_BRANCH="" HB_ROLE="" HB_BRANCH_N="" HB_REF_BRANCH=""
  local wt=""
  # 1. A worktree that has the task's branch (<role>/BRLAB-<n>) checked out.
  if [[ -n $HB_N ]]; then
    wt="$(git -C "$HB_PROJECT" worktree list --porcelain | awk -v n="$HB_N" '
      /^worktree /{ w = substr($0, 10) }
      /^branch /{ b = substr($0, 8); if (b ~ ("^refs/heads/[a-z-]+/BRLAB-" n "$")) { print w; exit } }')"
  fi
  # 2. The teammate's own worktree (.worktrees/<teammate_name>).
  if [[ -z $wt && -n $HB_TEAMMATE && -d "$HB_PROJECT/.worktrees/$HB_TEAMMATE" ]]; then wt="$HB_PROJECT/.worktrees/$HB_TEAMMATE"; fi
  # 3. The task's branch exists but is checked out nowhere (only the lead completes such a task).
  if [[ -z $wt && -n $HB_N && -z $HB_TEAMMATE ]]; then
    HB_REF_BRANCH="$(git -C "$HB_PROJECT" for-each-ref --format='%(refname:short)' "refs/heads/*/BRLAB-$HB_N" | head -1)"
  fi
  # 4. The input cwd, then this checkout.
  if [[ -z $wt && -n $HB_CWD && -d $HB_CWD ]]; then wt="$(git -C "$HB_CWD" rev-parse --show-toplevel 2>/dev/null || true)"; fi
  [[ -z $wt ]] && wt="$(git rev-parse --show-toplevel 2>/dev/null || echo "$HB_PROJECT")"
  HB_DIR="$wt"

  if [[ -n $HB_REF_BRANCH ]]; then
    HB_BRANCH="$HB_REF_BRANCH"
  else
    HB_BRANCH="$(git -C "$HB_DIR" symbolic-ref --short -q HEAD || echo "(detached)")"
  fi
  if [[ $HB_BRANCH =~ ^([a-z-]+)/BRLAB-([0-9]+)$ ]]; then
    HB_ROLE="${BASH_REMATCH[1]}"; HB_BRANCH_N="${BASH_REMATCH[2]}"
  elif [[ $HB_DIR == "$HB_PROJECT/.worktrees/"* ]]; then
    HB_ROLE="${HB_DIR#"$HB_PROJECT/.worktrees/"}"; HB_ROLE="${HB_ROLE%%/*}"
  elif [[ -n $HB_TEAMMATE ]] && hb_is_role "$HB_TEAMMATE"; then
    HB_ROLE="$HB_TEAMMATE"
  else
    HB_ROLE="lead"
  fi
}

# Changed files vs main, one per line (committed + uncommitted + untracked, or the ref range).
hb_changed_files() {
  if [[ -n $HB_REF_BRANCH ]]; then
    node "$HB_HARNESS/checks/gate.mjs" files --dir "$HB_PROJECT" --branch "$HB_REF_BRANCH"
  else
    node "$HB_HARNESS/checks/gate.mjs" files --dir "$HB_DIR"
  fi
}

# ---------- logging and results ----------

hb_log() {
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "${HB_EVENT:-?}" "${HB_SUBJECT%% *}" "${HB_ROLE:-${HB_TEAMMATE:-?}}" "${HB_BRANCH:-}" "$*" \
    >> "$HB_LOGS/$(date '+%Y-%m-%d').log"
}

# Counter per (key) for repeated blocks, so a blocked agent is not kept looping forever.
hb_bump() { local f="$HB_STATE/$1.count" n; n=$(( $(cat "$f" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$f"; echo "$n"; }
hb_reset() { rm -f "$HB_STATE/$1.count"; }
hb_key() { printf '%s' "$*" | tr -c 'A-Za-z0-9_.-' '_'; }

# Block with exit 2 and the message on stderr.
hb_fail() {
  local msg="$1"
  hb_log "BLOCK: ${msg%%$'\n'*}"
  printf '%s\n' "$msg" >&2
  exit 2
}

# Block, but after the cap let the agent go idle (JSON: decision block keeps the
# task open; continue:false stops the teammate's turn instead of looping).
hb_fail_capped() {
  local key="$1" cap="$2" msg="$3" n
  n="$(hb_bump "$key")"
  if (( n > cap )); then
    hb_log "BLOCK (cap $cap reached, teammate may idle): ${msg%%$'\n'*}"
    node -e 'const [r]=process.argv.slice(1);console.log(JSON.stringify({decision:"block",reason:r,continue:false,stopReason:"Gate still failing after several attempts: the lead has to step in."}))' \
      "$msg

This gate has failed $((n - 1)) times in a row. Stop and message the lead with the exact failure; the task stays in progress."
    exit 0
  fi
  hb_fail "$msg"
}

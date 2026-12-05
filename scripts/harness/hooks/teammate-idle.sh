#!/usr/bin/env bash
# TeammateIdle gate: a teammate may not go idle while it still owns an in-progress task.
# The hook input has no task fields, so the task list is read (never written) from
# ~/.claude/tasks/<team>/*.json. BR_HARNESS_TASKS_DIR overrides it (smoke test).
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
hb_read_input
[[ -z $HB_TEAMMATE ]] && exit 0

dirs=()
if [[ -n ${BR_HARNESS_TASKS_DIR:-} ]]; then
  dirs=("$BR_HARNESS_TASKS_DIR")
else
  team="${HB_TEAM:-}"
  [[ -z $team && -n $HB_SESSION ]] && team="session-${HB_SESSION:0:8}"
  if [[ -n $team && -d "$HOME/.claude/tasks/$team" ]]; then
    dirs=("$HOME/.claude/tasks/$team")
  else
    # Fallback: task lists of teams that are running now (their config dir exists).
    for t in "$HOME"/.claude/teams/*/; do
      [[ -d $t ]] || continue
      t="$(basename "$t")"
      [[ -d "$HOME/.claude/tasks/$t" ]] && dirs+=("$HOME/.claude/tasks/$t")
    done
  fi
fi
(( ${#dirs[@]} == 0 )) && exit 0

subject="$(node -e '
  const fs = require("fs"), path = require("path");
  const [who, ...dirs] = process.argv.slice(1);
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(d).filter((n) => n.endsWith(".json")); } catch { continue; }
    for (const n of names) {
      try {
        const t = JSON.parse(fs.readFileSync(path.join(d, n), "utf8"));
        if (t.status === "in_progress" && t.owner === who) { console.log(t.subject || t.id); process.exit(0); }
      } catch {}
    }
  }' "$HB_TEAMMATE" "${dirs[@]}")"

if [[ -n $subject ]]; then
  HB_SUBJECT="$subject"
  id="${subject%% *}"
  [[ $id =~ ^BRLAB-[0-9]+$ ]] || id="BRLAB-<n> ($subject)"
  hb_fail_capped "$(hb_key idle "$HB_TEAMMATE" "$id")" 2 "Mark $id completed if it is done, or tell the lead exactly what blocks you."
fi
# Nothing in progress: clear this teammate's idle counters.
rm -f "$HB_STATE/$(hb_key idle "$HB_TEAMMATE" "")"*.count
exit 0

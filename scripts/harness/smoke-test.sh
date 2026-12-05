#!/usr/bin/env bash
# Smoke test for the agent-teams hooks: feeds sample payloads and asserts exit codes.
# Uses throwaway worktrees (.worktrees/smoke-*) on throwaway branches (<role>/BRLAB-99x),
# a temporary logs dir and a fixture task list. Everything is removed on exit; main is never touched.
#
# Usage: bash scripts/harness/smoke-test.sh [--fast]   (--fast skips the real build case)

set -uo pipefail
HARNESS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HARNESS/../.." && pwd)"
HOOKS="$HARNESS/hooks"
FAST=0; [[ ${1:-} == "--fast" ]] && FAST=1

TMP="$(mktemp -d "${TMPDIR:-/tmp}/br-smoke.XXXXXX")"
export BR_HARNESS_LOGS="$TMP/logs"
WTS=() BRANCHES=()

cleanup() {
  for w in "${WTS[@]}"; do git -C "$ROOT" worktree remove --force "$w" >/dev/null 2>&1; done
  for b in "${BRANCHES[@]}"; do git -C "$ROOT" branch -D "$b" >/dev/null 2>&1; done
  git -C "$ROOT" worktree prune
  rm -rf "$TMP"
}
trap cleanup EXIT

pass=0 failn=0
payload() { # event subject description teammate
  node -e 'const [e,s,d,t]=process.argv.slice(1);const j={session_id:"smoke0000-test",transcript_path:"/dev/null",cwd:process.cwd(),permission_mode:"default",hook_event_name:e,task_id:"1",team_name:"session-smoke000"};if(s)j.task_subject=s;if(d)j.task_description=d;if(t)j.teammate_name=t;console.log(JSON.stringify(j))' "$@"
}
expect() { # name expected-exit hook payload [stdout-grep]
  local name="$1" want="$2" hook="$3" json="$4" grep_out="${5:-}" out err code
  out="$(printf '%s' "$json" | bash "$HOOKS/$hook" 2>"$TMP/err")"; code=$?
  err="$(cat "$TMP/err")"
  if [[ $code == "$want" && ( -z $grep_out || $out == *"$grep_out"* ) ]]; then
    pass=$((pass + 1)); printf 'PASS  %-58s exit %s\n' "$name" "$code"
  else
    failn=$((failn + 1)); printf 'FAIL  %-58s exit %s (want %s)\n' "$name" "$code" "$want"
    printf '      stderr: %s\n' "${err//$'\n'/$'\n'      }"; [[ -n $out ]] && printf '      stdout: %s\n' "$out"
  fi
  [[ $code == 2 && -n $err ]] && printf '      > %s\n' "$(printf '%s' "$err" | grep -v '^$' | awk 'NR<=2{l=$0} END{print l}' | cut -c1-110)"
}
worktree() { # role n  -> sets wt to a new .worktrees/smoke-<role>-<n> on <role>/BRLAB-<n> (no subshell: cleanup lists must persist)
  wt="$ROOT/.worktrees/smoke-$1-$2"; local br="$1/BRLAB-$2"
  git -C "$ROOT" branch -D "$br" >/dev/null 2>&1
  git -C "$ROOT" worktree add -q "$wt" -b "$br" main || { echo "cannot create worktree $wt"; exit 1; }
  WTS+=("$wt"); BRANCHES+=("$br")
}
commit() { git -C "$1" add -A && git -C "$1" commit -qm "$2" --no-verify; }

echo "== TaskCreated"
expect "bad subject" 2 task-created.sh "$(payload TaskCreated 'Lab data layer' $'Files: src/lab/**\nBody')"
expect "good subject and Files line" 0 task-created.sh "$(payload TaskCreated 'BRLAB-2 Lab data layer' $'Files: src/lab/store.ts, src/lab/selectors.ts\n\nBody')"
expect "good subject, no Files line" 2 task-created.sh "$(payload TaskCreated 'BRLAB-2 Lab data layer' 'Body only')"

echo "== TaskCompleted"
worktree engine 990
echo "// smoke" >> "$wt/src/ui/Feed.tsx"; commit "$wt" "BRLAB-990: touch a game-ui file"
P="$(payload TaskCompleted 'BRLAB-990 Smoke ownership' 'Files: src/engine/**' engine)"
expect "engine edits src/ui/Feed.tsx (outside ownership)" 2 task-completed.sh "$P"
expect "same failure, 2nd attempt" 2 task-completed.sh "$P" >/dev/null
expect "same failure, 3rd attempt" 2 task-completed.sh "$P" >/dev/null
expect "same failure, 4th attempt: block JSON, teammate may idle" 0 task-completed.sh "$P" '"decision":"block"'

worktree lab-ui 993
echo "// smoke" >> "$wt/src/app/Game.tsx"; commit "$wt" "BRLAB-993: Game.tsx before BRLAB-12"
expect "lab-ui edits Game.tsx before BRLAB-12 is merged" 2 task-completed.sh "$(payload TaskCompleted 'BRLAB-993 Smoke after' 'Files: x' lab-ui)"

worktree engine 991
fake="sk-ant-""api03-$(printf 'x%.0s' {1..40})"   # assembled at runtime: never a literal key in this file
printf 'export const k = "%s";\n' "$fake" > "$wt/src/engine/smoke-secret.ts"; commit "$wt" "BRLAB-991: planted fake key"
expect "planted fake key" 2 task-completed.sh "$(payload TaskCompleted 'BRLAB-991 Smoke secret' 'Files: src/engine/**' engine)"

worktree engine 994
expect "branch with no commits" 2 task-completed.sh "$(payload TaskCompleted 'BRLAB-994 Smoke empty' 'Files: src/engine/**' engine)"

expect "wrong teammate completes an engine branch" 2 task-completed.sh "$(payload TaskCompleted 'BRLAB-994 Smoke empty' 'Files: src/engine/**' platform)"

if (( FAST )); then
  echo "SKIP  clean engine change (real build + determinism)       --fast"
else
  worktree engine 992
  printf '\n// smoke-test comment\n' >> "$wt/src/engine/rng.ts"; commit "$wt" "BRLAB-992: comment"
  printf '\n<!-- smoke -->\n' >> "$wt/docs/DECISIONS.md"; commit "$wt" "BRLAB-992: shared doc"
  echo "      npm ci in the worktree…"
  (cd "$wt" && npm ci --prefer-offline --no-audit --no-fund >/dev/null 2>&1) || { echo "npm ci failed"; exit 1; }
  t0=$SECONDS
  expect "clean engine change (real build + determinism)" 0 task-completed.sh "$(payload TaskCompleted 'BRLAB-992 Smoke clean' 'Files: src/engine/rng.ts' engine)"
  echo "      gate time: $((SECONDS - t0)) s"
fi

echo "== TeammateIdle"
mkdir -p "$TMP/tasks"
printf '{"id":"7","subject":"BRLAB-992 Smoke clean","status":"in_progress","owner":"engine","blocks":[],"blockedBy":[]}\n' > "$TMP/tasks/7.json"
printf '{"id":"8","subject":"BRLAB-2 Lab data layer","status":"completed","owner":"lab-data","blocks":[],"blockedBy":[]}\n' > "$TMP/tasks/8.json"
export BR_HARNESS_TASKS_DIR="$TMP/tasks"
expect "idle with an in-progress task" 2 teammate-idle.sh "$(payload TeammateIdle '' '' engine)"
expect "idle with nothing in progress" 0 teammate-idle.sh "$(payload TeammateIdle '' '' lab-data)"
unset BR_HARNESS_TASKS_DIR

echo
echo "$pass passed, $failn failed"
(( failn == 0 ))

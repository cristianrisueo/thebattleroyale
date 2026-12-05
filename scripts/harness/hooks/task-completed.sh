#!/usr/bin/env bash
# TaskCompleted gate. Runs in the agent's worktree and stops at the first failure:
#   1. branch <role>/BRLAB-<n>, clean, rebased on main, at least one commit   (lead exempt)
#   2. every changed file inside the role's ownership                         (lead exempt)
#   3. secret scan of the diff
#   4. npm run build                                    (skipped for docs-only changes)
#   5. src/engine/** changed: EVENTS.md with events.ts, determinism check
#   6. src/ui/** or src/app/** changed: no arrows in buttons/links, EN/ES key parity
# Also fires when a teammate ends its turn with an in-progress task: exit 2 then
# means "keep working". After 3 failures in a row the teammate may go idle.
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
hb_read_input

if [[ -z $HB_N ]]; then
  hb_fail "Cannot complete \"$HB_SUBJECT\": the subject must start with BRLAB-<n>. Ask the lead to fix the task."
fi
hb_resolve_agent
KEY="$(hb_key completed "BRLAB-$HB_N")"
fail() { hb_fail_capped "$KEY" 3 "BRLAB-$HB_N is not done yet ($HB_ROLE, $HB_BRANCH in ${HB_DIR#"$HB_PROJECT/"}).
$1

If you are still working, keep going. If you are blocked, message the lead with the exact problem."; }
hb_log "start dir=${HB_DIR#"$HB_PROJECT/"}${HB_REF_BRANCH:+ ref=$HB_REF_BRANCH}"

# ---------- 1. branch ----------
if [[ $HB_ROLE != lead ]]; then
  expected="$HB_ROLE/BRLAB-$HB_N"
  if [[ -n $HB_TEAMMATE && $HB_TEAMMATE != "$HB_ROLE" ]]; then
    fail "[1 branch] Teammate \"$HB_TEAMMATE\" is completing a task on a $HB_ROLE branch ($HB_BRANCH). Each role works only on its own branches."
  fi
  if [[ $HB_BRANCH != "$expected" ]]; then
    fail "[1 branch] The worktree is on \"$HB_BRANCH\"; expected \"$expected\".
Create it from the latest main: git -C .worktrees/$HB_ROLE switch -c $expected main"
  fi
  if [[ -z $HB_REF_BRANCH ]]; then
    dirty="$(git -C "$HB_DIR" status --porcelain --untracked-files=normal | head -20)"
    if [[ -n $dirty ]]; then
      fail "[1 branch] Uncommitted changes in your worktree (commit them with git add <paths>, or discard them):
$dirty"
    fi
    if ! git -C "$HB_DIR" merge-base --is-ancestor main HEAD; then
      fail "[1 branch] $expected is not rebased onto the latest main. Run: git -C .worktrees/$HB_ROLE rebase main, then npm run build again."
    fi
    if [[ "$(git -C "$HB_DIR" rev-list --count main..HEAD)" == 0 ]]; then
      fail "[1 branch] $expected has no commits ahead of main."
    fi
  fi
fi

# ---------- 2. ownership ----------
if [[ $HB_ROLE != lead ]]; then
  if [[ -n $HB_REF_BRANCH ]]; then
    out="$(node "$HB_HARNESS/checks/gate.mjs" ownership --dir "$HB_PROJECT" --branch "$HB_REF_BRANCH" --role "$HB_ROLE" --project "$HB_PROJECT")" || fail "[2 ownership] $out"
  else
    out="$(node "$HB_HARNESS/checks/gate.mjs" ownership --dir "$HB_DIR" --role "$HB_ROLE" --project "$HB_PROJECT")" || fail "[2 ownership] $out"
  fi
fi

# ---------- 3. secrets ----------
if [[ -n $HB_REF_BRANCH ]]; then
  out="$(node "$HB_HARNESS/checks/gate.mjs" secrets --dir "$HB_PROJECT" --branch "$HB_REF_BRANCH")" || fail "[3 secrets] $out"
  # The branch is not checked out: the lead builds main after merging.
  hb_log "ok (refs only: build, engine and UI checks run on main after the merge)"
  hb_reset "$KEY"
  exit 0
fi
out="$(node "$HB_HARNESS/checks/gate.mjs" secrets --dir "$HB_DIR")" || fail "[3 secrets] $out"

files="$(hb_changed_files)"
if [[ -z $files ]]; then
  hb_log "ok (no changes)"
  hb_reset "$KEY"
  exit 0
fi

# ---------- 4. build ----------
if printf '%s\n' "$files" | grep -qv '\.md$'; then
  if [[ ! -d "$HB_DIR/node_modules/next" ]]; then
    fail "[4 build] $HB_DIR has no node_modules. Run: npm ci --prefer-offline --no-audit --no-fund (in the worktree; a symlink does not work with Turbopack)."
  fi
  blog="$HB_LOGS/build-$(hb_key "$HB_ROLE" "BRLAB-$HB_N").log"
  if ! (cd "$HB_DIR" && npm run build) > "$blog" 2>&1; then
    fail "[4 build] npm run build failed in ${HB_DIR#"$HB_PROJECT/"}. Last lines (full log: ${blog#"$HB_PROJECT/"}):
$(grep -v '^npm notice' "$blog" | tail -40)"
  fi
fi

# ---------- 5. engine ----------
if printf '%s\n' "$files" | grep -q '^src/engine/'; then
  if printf '%s\n' "$files" | grep -qx 'src/engine/events.ts' && ! printf '%s\n' "$files" | grep -qx 'docs/EVENTS.md'; then
    fail "[5 engine] src/engine/events.ts changed but docs/EVENTS.md did not. Keep them in sync in the same change."
  fi
  out="$(cd "$HB_DIR" && "$HB_PROJECT/node_modules/.bin/tsx" "$HB_HARNESS/checks/determinism.ts" "$HB_DIR" 2>&1)" || fail "[5 engine] Determinism check failed:
$(printf '%s\n' "$out" | tail -20)"
fi

# ---------- 6. UI ----------
ui_files="$(printf '%s\n' "$files" | grep -E '^src/(ui|app|i18n)/' || true)"
if [[ -n $ui_files ]]; then
  # shellcheck disable=SC2086
  out="$(cd "$HB_DIR" && "$HB_PROJECT/node_modules/.bin/tsx" "$HB_HARNESS/checks/ui.ts" "$HB_DIR" $ui_files 2>&1)" || fail "[6 ui] $out"
fi

hb_log "ok ($(printf '%s\n' "$files" | wc -l | tr -d ' ') files)"
hb_reset "$KEY"
exit 0

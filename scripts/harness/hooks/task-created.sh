#!/usr/bin/env bash
# TaskCreated gate: every task in the shared list maps to one Notion board task.
# Subject "BRLAB-<n> <title>", and a "Files:" line in the description.
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
hb_read_input

FORMAT='Expected format:
  subject:      BRLAB-<n> <title>            (e.g. "BRLAB-2 Lab data layer")
  description:  must contain a line starting with "Files:" listing the paths the task owns,
                then the full task page body and its dependencies.'

if [[ -z $HB_N || ! $HB_SUBJECT =~ ^BRLAB-[0-9]+\ [^[:space:]] ]]; then
  hb_fail "Task rejected: the subject \"$HB_SUBJECT\" does not start with \"BRLAB-<n> \" followed by the title.
$FORMAT"
fi
if ! printf '%s\n' "$HB_DESCRIPTION" | grep -Eq '^[[:space:]]*(\*\*)?Files:'; then
  hb_fail "Task rejected: the description of $HB_SUBJECT has no \"Files:\" line.
$FORMAT"
fi
hb_log "ok"
exit 0

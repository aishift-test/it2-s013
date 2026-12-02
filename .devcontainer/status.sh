#!/usr/bin/env bash
# One line shown under the Claude prompt: is the work saved, and where is the live page.
cat >/dev/null 2>&1   # Claude sends JSON on stdin; not needed
S="${HOME}/.hackathon/save-status"
NOW=$(date +%s)
if [ -f "$S" ]; then
  read -r T R < "$S"
  AGE=$(( (NOW - T) / 60 ))
  case "$R" in
    ok)       MSG="Saved online ${AGE} min ago" ;;
    failed)   MSG="NOT saved yet. Ask Claude: why is my work not saved?" ;;
    big:*)    MSG="File too big to save: ${R#big:}. Delete it or use a smaller one." ;;
    *)        MSG="Saving..." ;;
  esac
else
  MSG="Saving starts in 5 minutes"
fi
URL=""
# Resolve to the actual repo root, not wherever this happened to be started from
# (the terminal could be inside landing-page/ or my-project/) - otherwise the
# my-project check below could look in the wrong place and give the wrong link.
BASE="${WORKSPACE_DIR:-$PWD}"
ROOT="$(git -C "$BASE" rev-parse --show-toplevel 2>/dev/null)"
[ -n "$ROOT" ] && BASE="$ROOT"
REMOTE=$(git -C "$BASE" remote get-url origin 2>/dev/null | grep 'github\.com' | sed -E 's#(\.git)?$##; s#^.*github.com[:/]##')
# Same rule as CLAUDE.md: the current folder is my-project/ once it exists, else
# landing-page/ - the bare repo root never has a page, so never link to it.
FOLDER="landing-page"; [ -d "$BASE/my-project" ] && FOLDER="my-project"
# Found 3 Dec: the Assistant asks for a "Project code" but nothing ever told the
# student what theirs IS, once setup's one-time screen (step 4) has scrolled past -
# shown here instead, since this line is already up every single time they look.
if [ -n "$REMOTE" ]; then OWNER=${REMOTE%%/*}; REPO=${REMOTE#*/}; URL=" | Project code: ${REPO} | Your page: https://${OWNER}.github.io/${REPO}/${FOLDER}/"; fi
echo "${MSG}${URL}"

#!/bin/sh
# ClawGuard GitHub Action entrypoint.
# Single scan: writes the markdown report + terminal output into the job summary,
# then exits with the scanner's own exit code (0 clean / 1 HIGH / 3 drift).
PATH_SCAN="${INPUT_PATH:-.}"
case "$PATH_SCAN" in
  /*) ;;
  *) PATH_SCAN="$GITHUB_WORKSPACE/$PATH_SCAN" ;;
esac
STRICT="${INPUT_STRICT:-false}"
# GitHub preserves hyphens in INPUT_* names (INPUT_FAIL-ON), so read both spellings.
FAIL_ON="$(printenv 'INPUT_FAIL-ON' 2>/dev/null)"
[ -z "$FAIL_ON" ] && FAIL_ON="$(printenv 'INPUT_FAIL_ON' 2>/dev/null)"
HISTORY="${INPUT_HISTORY:-false}"

# containers run as root while checkouts belong to the runner uid: git would
# refuse every repo with "dubious ownership" and --history would silently empty
git config --global --add safe.directory '*' 2>/dev/null || true

cd "$(dirname "$0")"

args="--no-color --path $PATH_SCAN --md /tmp/report.md"
[ "$STRICT" = "true" ] && args="$args --strict"
[ -n "$FAIL_ON" ] && args="$args --fail-on $FAIL_ON"
[ "$HISTORY" = "true" ] && args="$args --history"

node bin/clawguard.js $args > /tmp/out.txt
code=$?

if [ -f /tmp/report.md ]; then
  cat /tmp/report.md >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
fi
{
  echo '### clawguard output'
  echo '```'
  cat /tmp/out.txt
  echo '```'
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

exit $code
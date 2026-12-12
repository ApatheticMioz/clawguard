#!/bin/sh
# ClawGuard GitHub Action entrypoint.
# Single scan: writes the markdown report + terminal output into the job summary,
# then exits with the scanner's own exit code (0 clean / 1 HIGH / 3 drift).
PATH_SCAN="${INPUT_PATH:-$GITHUB_WORKSPACE}"
STRICT="${INPUT_STRICT:-false}"
FAIL_ON="${INPUT_FAIL_ON:-}"
HISTORY="${INPUT_HISTORY:-false}"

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
#!/bin/sh
# ClawGuard GitHub Action entrypoint.
# Runs the scanner against $INPUT_PATH (default: workspace), writes the report
# into the job summary, and fails the job on HIGH findings (or any, with strict).
set -e

PATH_SCAN="${INPUT_PATH:-$GITHUB_WORKSPACE}"
STRICT="${INPUT_STRICT:-false}"

cd "$(dirname "$0")"

node bin/clawguard.js --no-color --path "$PATH_SCAN" --md /tmp/report.md || true

if [ -f /tmp/report.md ]; then
  cat /tmp/report.md >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
fi

if [ "$STRICT" = "true" ]; then
  node bin/clawguard.js --no-color --strict --path "$PATH_SCAN" > /dev/null || exit 1
else
  # exit 1 only when HIGH findings are present
  node bin/clawguard.js --no-color --path "$PATH_SCAN" > /dev/null || exit 1
fi
#!/bin/sh
# ClawGuard container entrypoint. Dual purpose:
#
#   1. GitHub Action (GITHUB_ACTIONS=true, INPUT_* set): single scan, writes the
#      markdown report + terminal output into the job summary, exits with the
#      scanner's own code (0 clean / 1 HIGH / 3 drift).
#   2. MCP server (default): speaks JSON-RPC on stdio, so
#      `docker run -i --rm ghcr.io/apatheticmioz/clawguard:<ver>` is a valid
#      MCP server declaration.
#
# Explicit arguments always win: `docker run ... --version`, `--path /scan`,
# or `clawguard-mcp`.

cd "$(dirname "$0")" || exit 1

# --- explicit CLI use ---------------------------------------------------------
if [ "$#" -gt 0 ]; then
  case "$1" in
    clawguard-mcp|mcp)
      shift
      exec node bin/clawguard-mcp.js "$@"
      ;;
    *)
      exec node bin/clawguard.js "$@"
      ;;
  esac
fi

# --- GitHub Action flow -------------------------------------------------------
if [ "${GITHUB_ACTIONS:-false}" = "true" ] || [ -n "${INPUT_PATH:-}" ]; then
  PATH_SCAN="${INPUT_PATH:-.}"
  case "$PATH_SCAN" in
    /*) ;;
    *) PATH_SCAN="${GITHUB_WORKSPACE:-.}/$PATH_SCAN" ;;
  esac
  STRICT="${INPUT_STRICT:-false}"
  # GitHub preserves hyphens in INPUT_* names (INPUT_FAIL-ON), so read both spellings.
  FAIL_ON="$(printenv 'INPUT_FAIL-ON' 2>/dev/null)"
  [ -z "$FAIL_ON" ] && FAIL_ON="$(printenv 'INPUT_FAIL_ON' 2>/dev/null)"
  HISTORY="${INPUT_HISTORY:-false}"

  # containers run as root while checkouts belong to the runner uid: git would
  # refuse every repo with "dubious ownership" and --history would silently empty
  git config --global --add safe.directory '*' 2>/dev/null || true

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
fi

# --- default: MCP server on stdio --------------------------------------------
exec node bin/clawguard-mcp.js

#!/usr/bin/env bash
# SessionStart hook: prepares a hosted (claude --cloud) session. Does nothing on a local machine.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
set -e
cd "$CLAUDE_PROJECT_DIR/frontend"
if [ ! -d node_modules ]; then npm ci --no-audit --no-fund; fi

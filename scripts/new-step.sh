#!/usr/bin/env bash
# Create a worktree for one explorer step: .claude/worktrees/cd-<step> on branch cd-<step>, from science-integration.
# Usage: scripts/new-step.sh <step> <port>      (runs from anywhere in the repo)
# It does not bake: it prints the bake command, to run under the heavy-job lock.
set -euo pipefail

if [ $# -ne 2 ]; then echo "usage: scripts/new-step.sh <step> <port>" >&2; exit 2; fi
step=$1; port=$2
case "$step" in *[!A-Za-z0-9._-]*|'') echo "new-step: bad step name '$step' (letters, digits, . _ - only)" >&2; exit 2;; esac
case "$port" in *[!0-9]*|'') echo "new-step: port must be a number" >&2; exit 2;; esac

# the main checkout is the parent of the shared git dir, from any worktree
common=$(git rev-parse --path-format=absolute --git-common-dir)
root=$(dirname "$common")
wt="$root/.claude/worktrees/cd-$step"
branch="cd-$step"

if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "new-step: port $port is in use:" >&2; lsof -nP -iTCP:"$port" -sTCP:LISTEN >&2; exit 1
fi
if [ -e "$wt" ]; then echo "new-step: $wt already exists" >&2; exit 1; fi
if git -C "$root" show-ref --verify --quiet "refs/heads/$branch"; then echo "new-step: branch $branch already exists" >&2; exit 1; fi

git -C "$root" worktree add -b "$branch" "$wt" science-integration
cd "$wt/frontend"
ln -s ../../integ/frontend/node_modules node_modules      # shared dependencies (npm install runs only in integ)
ln -s ../../../../frontend/.env.local .env.local          # the main checkout's keys

cat <<MSG

worktree: .claude/worktrees/cd-$step   ($wt)
branch:   $branch
port:     $port   (npx vite --port $port --strictPort --host 127.0.0.1)
Level packages are not committed. Bake them under the lock, from the worktree's frontend/:
  cd .claude/worktrees/cd-$step/frontend && npm run heavy -- npm run bake:levels
For the brief: step plan path, worktree, port.
MSG

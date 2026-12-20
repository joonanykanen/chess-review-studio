#!/bin/bash
# Double-click launcher for macOS. Requires Node.js and ffmpeg on your PATH.
cd "$(dirname "$0")" || exit 1

if [ ! -d node_modules ]; then
  echo "Installing dependencies…"
  npm install --no-fund --no-audit || {
    echo
    echo "npm install failed. Fix the error above, then run ./start.command again."
    read -r -p "Press Return to close…" _
    exit 1
  }
fi

node server.js --open

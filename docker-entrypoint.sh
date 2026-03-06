#!/bin/sh
set -e

# Init data directory on first run (copy default CLAUDE.md from image)
if [ ! -f "$DATA_DIR/CLAUDE.md" ]; then
  echo "[entrypoint] First run — initializing data directory..."
  cp /app/CLAUDE.md "$DATA_DIR/CLAUDE.md"
  mkdir -p "$DATA_DIR/logs" "$DATA_DIR/reviews"
  echo "[entrypoint] Done."
fi

exec "$@"

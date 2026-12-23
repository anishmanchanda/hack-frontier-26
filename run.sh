#!/usr/bin/env bash
# Serves the demo on http://localhost:$PORT (default 8000). Needs Node 22.18 or newer.
set -euo pipefail
cd "$(dirname "$0")"
export npm_config_cache="$PWD/.cache/npm" PORT="${PORT:-8000}"
command -v node >/dev/null || { echo "Install Node 22.18 or newer first: https://nodejs.org"; exit 1; }
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-fund --no-audit; touch node_modules/.package-lock.json
fi
npm run --silent build
echo "Unheard is at http://localhost:$PORT"
exec node node_modules/vite/bin/vite.js preview --port "$PORT" --strictPort --host localhost

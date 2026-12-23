#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source scripts/setup.sh
build_demo
exec node node_modules/vite/bin/vite.js preview --configLoader native --port "${PORT:-8000}" --strictPort --host localhost

#!/usr/bin/env bash
# Installs what it needs inside this folder and runs every automated test.
set -euo pipefail
# Python wheels and Node packages stay in this folder.
cd "$(dirname "$0")"
export npm_config_cache="$PWD/.cache/npm" PIP_CACHE_DIR="$PWD/.cache/pip" PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers" PIP_DISABLE_PIP_VERSION_CHECK=1
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-fund --no-audit; touch node_modules/.package-lock.json
fi
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -c 'import numpy, pandas, pyreadstat, pytest' 2>/dev/null || .venv/bin/pip install -q -r requirements-dev.txt

.venv/bin/python scripts/build_people.py
node scripts/results.ts
pids=()
.venv/bin/python scripts/check_claim.py & pids+=($!)
.venv/bin/python -m pytest -q tests/py & pids+=($!)
npm run --silent test:unit & pids+=($!)
fail=0; for p in "${pids[@]}"; do wait "$p" || fail=1; done
[ $fail = 0 ] || { echo "TESTS FAILED"; exit 1; }

npm run --silent build
code=0; node tests/browser.mjs || code=$?
if [ $code = 77 ] && curl -sI -m 5 -o /dev/null https://cdn.playwright.dev/ 2>/dev/null; then
  echo "Trying to download a test browser into .cache/browsers"
  code=0; if node node_modules/playwright/cli.js install chromium; then node tests/browser.mjs || code=$?; else code=77; fi
fi
if [ $code = 77 ]; then
  echo "NOT RUN: the real-browser tests, because no browser could start here. Install Chrome to run them."
  [ "${REQUIRE_BROWSER:-}" = 1 ] && exit 1
  echo "ALL OTHER TESTS PASSED, including the page test in a simulated browser."; exit 0
fi
[ $code = 0 ] || { echo "BROWSER TESTS FAILED"; exit 1; }
echo "ALL TESTS PASSED"

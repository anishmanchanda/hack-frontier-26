#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source scripts/setup.sh

# Framework Python on macOS can also fail to resolve a venv under a restricted
# parent. Use that environment's base interpreter and local packages in that case.
install_python() {
  local dir=$1 imports=$2 requirements=$3 base site
  if [ ! -x "$dir/bin/python" ]; then
    python3 -m venv --without-pip "$dir"
  fi
  if "$dir/bin/python" -V >/dev/null 2>&1; then
    python_cmd=("$dir/bin/python")
    if ! "${python_cmd[@]}" -c "$imports" 2>/dev/null; then
      "${python_cmd[@]}" -m ensurepip
      "${python_cmd[@]}" -m pip install -q -r "$requirements"
    fi
  else
    base=$(sed -n 's/^executable = //p' "$dir/pyvenv.cfg")
    if [ ! -x "$base" ]; then base=python3; fi
    site="$PWD/$dir/lib/$("$base" -c 'import sys;print("python%d.%d"%sys.version_info[:2])')/site-packages"
    python_cmd=(env "PYTHONPATH=$site" PYTHONNOUSERSITE=1 "$base")
    "${python_cmd[@]}" -c "$imports" 2>/dev/null || "$base" -m pip install --target "$site" -q -r "$requirements"
  fi
}

install_python .venv 'import numpy, pandas, pyreadstat, pytest' requirements-dev.txt
"${python_cmd[@]}" scripts/build_people.py
node scripts/results.ts
"${python_cmd[@]}" scripts/check_constants.py
node scripts/real_sounds.ts
"${python_cmd[@]}" scripts/check_assumptions.py
if [ ! -f data/nhanes_full.csv ]; then "${python_cmd[@]}" scripts/check_survey.py; fi
"${python_cmd[@]}" scripts/check_claim.py

# These read the figures made above and never write to each other's files, so they run together.
logs=.cache/test-logs; mkdir -p "$logs"
"${python_cmd[@]}" -m pytest -q tests/py >"$logs/pytest.txt" 2>&1 & pytest_job=$!
node node_modules/vitest/vitest.mjs run --configLoader native >"$logs/vitest.txt" 2>&1 & vitest_job=$!
build_demo >"$logs/build.txt" 2>&1 & build_job=$!
failed=0
wait "$pytest_job" || failed=1
wait "$vitest_job" || failed=1
wait "$build_job" || failed=1
cat "$logs/pytest.txt" "$logs/vitest.txt" "$logs/build.txt"
if [ "$failed" != 0 ]; then echo "TESTS FAILED"; exit 1; fi
code=0
node tests/browser.mjs || code=$?
if [ "$code" = 77 ]; then
  echo 'Trying the Chromium inside QtWebEngine from PyPI.'
  install_python .cache/qt 'import PySide6.QtWebEngineWidgets' requirements-browser.txt
  "${python_cmd[@]}" tests/qt_browser.py "${CDP_PORT:-12419}" node tests/browser.mjs
elif [ "$code" != 0 ]; then
  exit "$code"
fi
echo "ALL TESTS PASSED"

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
node scripts/real_sounds.ts
"${python_cmd[@]}" scripts/check_assumptions.py
if [ ! -f data/nhanes_full.csv ]; then "${python_cmd[@]}" scripts/check_survey.py; fi
"${python_cmd[@]}" scripts/check_claim.py
"${python_cmd[@]}" -m pytest -q tests/py
node node_modules/vitest/vitest.mjs run --configLoader native
build_demo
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

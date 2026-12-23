# Shared by run.sh and test.sh, from the project root.
export npm_config_cache="$PWD/.cache/npm" PIP_CACHE_DIR="$PWD/.cache/pip" PIP_DISABLE_PIP_VERSION_CHECK=1
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/browsers" XDG_CACHE_HOME="$PWD/.cache"
mkdir -p .cache
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ] || [ ! -f node_modules/vite/bin/vite.js ]; then
  npm ci --no-fund --no-audit
  touch node_modules/.package-lock.json
fi

# Some sandboxes permit the checkout but forbid stat on an ancestor.
# Keep module paths lexical there and invoke the installed native compiler directly.
compiler=(node node_modules/typescript/bin/tsc)
if ! node -e 'require("node:fs").realpathSync(".")' 2>/dev/null; then
  export NODE_OPTIONS="${NODE_OPTIONS:-} --preserve-symlinks --preserve-symlinks-main"
  compiler=("node_modules/@typescript/typescript-$(node -p 'process.platform+"-"+process.arch')/lib/tsc")
fi
build_demo() {
  "${compiler[@]}" --noEmit
  node node_modules/vite/bin/vite.js build --configLoader native
}

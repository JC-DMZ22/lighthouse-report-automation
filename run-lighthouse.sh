#!/usr/bin/env bash
#
# run-lighthouse.sh — single-command Lighthouse sweep against Chrome Canary.
#
#   1. Loops through every URL in URLS=()
#   2. Runs Lighthouse (perf / a11y / best-practices / seo) against Chrome Canary
#   3. Saves one JSON per site into ./lh-results/<slug>.json
#   4. Calls build-report.js to emit one self-contained HTML dashboard
#
# A failure on any single site is logged and skipped — the run never aborts.
#
# Prerequisite:  npm install -g lighthouse
#
# Usage:
#   ./run-lighthouse.sh                 # headless Canary (default)
#   HEADLESS=0 ./run-lighthouse.sh      # show the browser window
#   CHROME_PATH=/custom/path ./run-lighthouse.sh   # override Canary path
#
set -uo pipefail   # NOTE: no `-e` — we want to continue past individual site failures.

# ---------------------------------------------------------------------------
# URLs to audit. Replace the placeholders with the real 10 URLs.
# ---------------------------------------------------------------------------
URLS=(
  "https://example.org"
  "https://example.net"
  "https://www.wikipedia.org"
  "https://www.mozilla.org"
  "https://web.dev"
  "https://developer.mozilla.org"
  "https://www.cloudflare.com"
  "https://www.nytimes.com"
  "https://github.com"
)

# ---------------------------------------------------------------------------
# Locate Chrome Canary. Override by exporting CHROME_PATH before running.
#
#   macOS:   /Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary
#   Windows: %LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe
#   Linux:   google-chrome-canary  (usually on PATH)
# ---------------------------------------------------------------------------
detect_canary() {
  # Respect an explicit override.
  if [[ -n "${CHROME_PATH:-}" ]]; then
    echo "$CHROME_PATH"; return
  fi

  local uname_s
  uname_s="$(uname -s 2>/dev/null || echo unknown)"
  case "$uname_s" in
    Darwin)
      echo "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary"
      ;;
    Linux)
      # Windows paths still apply under WSL/Git-Bash via MINGW/CYGWIN (handled below).
      command -v google-chrome-canary 2>/dev/null || echo "google-chrome-canary"
      ;;
    MINGW*|MSYS*|CYGWIN*)
      echo "${LOCALAPPDATA:-$HOME/AppData/Local}\\Google\\Chrome SxS\\Application\\chrome.exe"
      ;;
    *)
      echo "google-chrome-canary"
      ;;
  esac
}

CHROME_PATH="$(detect_canary)"
export CHROME_PATH   # Lighthouse honors CHROME_PATH when launching Chrome.

# ---------------------------------------------------------------------------
# Chrome flags. Headless-new by default; flip HEADLESS=0 to watch the run.
# ---------------------------------------------------------------------------
HEADLESS="${HEADLESS:-1}"
if [[ "$HEADLESS" == "1" ]]; then
  CHROME_FLAGS="--headless=new --no-sandbox --disable-gpu"
else
  CHROME_FLAGS="--no-sandbox --disable-gpu"
fi

CATEGORIES="performance,accessibility,best-practices,seo"
OUT_DIR="./lh-results"
DASHBOARD="lighthouse-dashboard.html"
mkdir -p "$OUT_DIR"

# URL -> slug: strip scheme, replace every non-alphanumeric run with "_".
slugify() {
  echo "$1" \
    | sed -E 's#^[a-zA-Z][a-zA-Z0-9+.-]*://##' \
    | sed -E 's#[^a-zA-Z0-9]+#_#g' \
    | sed -E 's#^_+|_+$##g'
}

echo "Chrome Canary : $CHROME_PATH"
echo "Chrome flags  : $CHROME_FLAGS"
echo "Categories    : $CATEGORIES"
echo "Output dir    : $OUT_DIR"
echo "Sites         : ${#URLS[@]}"
echo "--------------------------------------------------------------------"

ok=0; fail=0
for url in "${URLS[@]}"; do
  slug="$(slugify "$url")"
  out="$OUT_DIR/$slug.json"
  echo ">> Auditing $url  ->  $out"

  if lighthouse "$url" \
      --quiet \
      --output=json \
      --output-path="$out" \
      --only-categories="$CATEGORIES" \
      --chrome-flags="$CHROME_FLAGS"; then
    echo "   OK"
    ok=$((ok + 1))
  else
    echo "   !! FAILED ($url) — continuing" >&2
    fail=$((fail + 1))
  fi
done

echo "--------------------------------------------------------------------"
echo "Audits complete: $ok succeeded, $fail failed."
echo "Building dashboard -> $DASHBOARD"
node "$(dirname "$0")/build-report.js" "$OUT_DIR" "$DASHBOARD"
echo "Done. Open $DASHBOARD"

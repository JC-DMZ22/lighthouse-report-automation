# Lighthouse Report Automation

One command audits 10 websites with **Lighthouse** against **Chrome Canary**, saves one JSON per site, and compiles everything into a single self-contained dark-theme HTML dashboard with charts.

```
run-lighthouse.sh ──► lighthouse (×10, Canary) ──► lh-results/*.json ──► build-report.js ──► lighthouse-dashboard.html
```

---

## Prerequisites

| Tool | Install | Notes |
|------|---------|-------|
| Node.js | https://nodejs.org | v18+ (tested on v20) |
| Lighthouse | `npm install -g lighthouse` | **Required** — provides the `lighthouse` CLI |
| Chrome Canary | https://www.google.com/chrome/canary/ | The audits run against Canary, not stable Chrome |

Verify:

```bash
node --version
lighthouse --version
```

---

## Files

| File | Purpose |
|------|---------|
| `run-lighthouse.sh` | The single command. Detects Canary, loops the URLs, runs Lighthouse, then builds the dashboard. |
| `build-report.js` | Plain Node (no framework). Parses `lh-results/*.json` → emits `lighthouse-dashboard.html`. |
| `lh-results/` | Per-site JSON reports (created on first run; persisted so you can re-render without re-auditing). |
| `lighthouse-dashboard.html` | The generated dashboard (created on first run). |

---

## Quick start

```bash
# 1. install the CLI once
npm install -g lighthouse

# 2. add your URLs (see "Configure the URLs" below), then run:
cd lighthouse-report-automation
./run-lighthouse.sh

# 3. open the dashboard
open lighthouse-dashboard.html        # macOS
xdg-open lighthouse-dashboard.html    # Linux
start lighthouse-dashboard.html       # Windows (Git Bash)
```

That's it — one command does all 10 audits and builds the report.

---

## Configure the URLs

Edit the `URLS=()` array near the top of `run-lighthouse.sh` (currently placeholders):

```bash
URLS=(
  "https://your-site-1.com"
  "https://your-site-2.com"
  # ... up to 10
)
```

Each URL becomes a filename via a **slug** function — strip the scheme, replace every non-alphanumeric run with `_`:

```
https://www.example.com/path?x=1   ->   lh-results/www_example_com_path_x_1.json
```

---

## How it works

### 1. `run-lighthouse.sh`
1. **Detects Chrome Canary** for your OS (override with `CHROME_PATH`) and exports `CHROME_PATH` so Lighthouse launches Canary.
2. **Builds Chrome flags** — defaults to `--headless=new --no-sandbox --disable-gpu`.
3. **Loops every URL** and runs:
   ```bash
   lighthouse "$url" --quiet --output=json \
     --output-path="lh-results/<slug>.json" \
     --only-categories="performance,accessibility,best-practices,seo" \
     --chrome-flags="$CHROME_FLAGS"
   ```
4. **Never aborts on failure** — a site that errors is logged (`!! FAILED … continuing`) and skipped; the script ends with an `ok/fail` tally.
5. **Builds the dashboard** by invoking `build-report.js`.

### 2. `build-report.js`
- Reads every `*.json` in the results dir.
- Extracts the four **category scores** (0–100) and **metrics**: FCP, LCP, Speed Index (seconds), TBT (ms), CLS (unitless).
- Handles missing/`null` audits and malformed JSON gracefully (renders `—`, skips broken files with a warning).
- Writes one **self-contained** `lighthouse-dashboard.html` (Chart.js loaded from cdnjs):
  - Grouped **bar chart** of the four category scores per site.
  - **Bar chart** of timing metrics (LCP / FCP / Speed Index in seconds, lower is better).
  - Color-coded **summary table**: 🟢 ≥ 90, 🟠 50–89, 🔴 < 50, grey `—` for n/a.

---

## Options

### Toggle headless

```bash
HEADLESS=0 ./run-lighthouse.sh     # show the Canary window during the run
./run-lighthouse.sh                # headless (default)
```

### Override the Canary path

The script auto-detects per OS, but you can force a path:

```bash
CHROME_PATH="/custom/path/to/canary" ./run-lighthouse.sh
```

**Per-OS Canary locations:**

| OS | Path |
|----|------|
| macOS | `/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary` |
| Windows | `%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe` |
| Linux | `google-chrome-canary` (on `PATH`) |

### Re-render the dashboard WITHOUT re-auditing

The per-site JSON persists, so you can rebuild the HTML on its own:

```bash
node build-report.js lh-results lighthouse-dashboard.html
```

Arguments are `[resultsDir] [outFile]` (default `lh-results` and `lighthouse-dashboard.html`).

---

## Cross-platform notes

- **macOS** — runs on the stock bash 3.2 (only indexed arrays + BSD-compatible `sed -E` are used). On first launch, macOS Gatekeeper may quarantine a freshly downloaded Canary; open it once via Finder to clear that.
- **Windows** — run under **Git Bash** or **WSL**. The script detects `MINGW*/MSYS*/CYGWIN*` and builds the `%LOCALAPPDATA%` path.
- **Linux / WSL** — expects `google-chrome-canary` on `PATH`; otherwise set `CHROME_PATH`. `--no-sandbox` is included by default (needed in many container/WSL setups).

---

## Score stability

Lighthouse scores vary run-to-run (network, CPU contention, ad/3rd-party variance). For more stable numbers:

- Add `--throttling-method=devtools` to the `lighthouse` call for simulated-vs-applied throttling consistency.
- **Median of 3 runs** — run each URL three times and keep the median report. Ask and this can be wired into the script as a `RUNS=3` mode.

---

## Sites that need login or navigation

The shell loop audits a cold URL. If a site needs a **login** or a **click-through flow** before the page worth auditing exists, swap the loop for a **Puppeteer + Lighthouse programmatic-API** script: drive Canary through each flow first, then run the audit against the live page. `build-report.js` stays unchanged — it still just reads `lh-results/*.json`.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `lighthouse: command not found` | `npm install -g lighthouse` |
| All sites fail immediately | Canary path wrong → set `CHROME_PATH`; confirm Canary is installed |
| `No Lighthouse JSON found` in dashboard | The audits didn't produce JSON — check the run log; confirm `lh-results/` has `*.json` |
| Chrome won't start in WSL/container | Keep `--no-sandbox` (default); try `HEADLESS=1` |
| Charts blank | The page needs internet to load Chart.js from cdnjs |

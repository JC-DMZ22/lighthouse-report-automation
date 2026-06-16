#!/usr/bin/env node
/*
 * build-report.js — parse every Lighthouse JSON in a results dir and emit ONE
 * self-contained dark-theme HTML dashboard (Chart.js from cdnjs).
 *
 *   node build-report.js [resultsDir] [outFile]
 *   node build-report.js lh-results lighthouse-dashboard.html   (defaults)
 *
 * Re-runnable on its own — it only reads the persisted per-site JSON, so the
 * dashboard can be regenerated without re-auditing.
 *
 * Tolerates partial / malformed reports: missing categories or audits become
 * null and render as gaps rather than crashing the build.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const resultsDir = process.argv[2] || "lh-results";
const outFile = process.argv[3] || "lighthouse-dashboard.html";

// 0..1 score -> 0..100 (rounded); null/undefined stays null.
const toScore = (cat) =>
  cat && typeof cat.score === "number" ? Math.round(cat.score * 100) : null;

// numericValue is in ms for timings, unitless for CLS. null if audit missing.
const numeric = (audits, id) => {
  const a = audits && audits[id];
  return a && typeof a.numericValue === "number" ? a.numericValue : null;
};

// human-readable string the audit already formatted ("1.2 s", "0.01", ...).
const display = (audits, id) => {
  const a = audits && audits[id];
  return a && a.displayValue ? a.displayValue : null;
};

const msToS = (ms) => (ms == null ? null : +(ms / 1000).toFixed(2));

function parseReport(filePath) {
  let json;
  try {
    json = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (e) {
    console.warn(`!! skipping ${path.basename(filePath)}: ${e.message}`);
    return null;
  }

  const cats = json.categories || {};
  const audits = json.audits || {};

  return {
    slug: path.basename(filePath, ".json"),
    url: json.finalDisplayedUrl || json.finalUrl || json.requestedUrl || json.lhr?.finalUrl || "(unknown)",
    fetchedAt: json.fetchTime || null,
    scores: {
      performance: toScore(cats.performance),
      accessibility: toScore(cats.accessibility),
      "best-practices": toScore(cats["best-practices"]),
      seo: toScore(cats.seo),
    },
    metrics: {
      // seconds (lower is better)
      fcp: msToS(numeric(audits, "first-contentful-paint")),
      lcp: msToS(numeric(audits, "largest-contentful-paint")),
      speedIndex: msToS(numeric(audits, "speed-index")),
      // ms
      tbt: numeric(audits, "total-blocking-time"),
      // unitless
      cls: numeric(audits, "cumulative-layout-shift"),
    },
    display: {
      fcp: display(audits, "first-contentful-paint"),
      lcp: display(audits, "largest-contentful-paint"),
      speedIndex: display(audits, "speed-index"),
      tbt: display(audits, "total-blocking-time"),
      cls: display(audits, "cumulative-layout-shift"),
    },
  };
}

function loadAll(dir) {
  if (!fs.existsSync(dir)) {
    console.error(`Results dir not found: ${dir}`);
    process.exit(1);
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith(".json"))
    .map((f) => path.join(dir, f));

  const sites = files.map(parseReport).filter(Boolean);
  sites.sort((a, b) => a.slug.localeCompare(b.slug));
  return sites;
}

// --- color helpers (server-side, for the table) -----------------------------
const scoreColor = (s) =>
  s == null ? "#555" : s >= 90 ? "#2ecc71" : s >= 50 ? "#f39c12" : "#e74c3c";

const cell = (s) =>
  `<td style="color:${scoreColor(s)};font-weight:600;text-align:center">${
    s == null ? "—" : s
  }</td>`;

const fmt = (v, suffix = "") => (v == null ? "—" : `${v}${suffix}`);

// --- HTML --------------------------------------------------------------------
function buildHtml(sites) {
  const labels = sites.map((s) => s.slug);

  const data = {
    labels,
    perf: sites.map((s) => s.scores.performance),
    a11y: sites.map((s) => s.scores.accessibility),
    bp: sites.map((s) => s.scores["best-practices"]),
    seo: sites.map((s) => s.scores.seo),
    fcp: sites.map((s) => s.metrics.fcp),
    lcp: sites.map((s) => s.metrics.lcp),
    si: sites.map((s) => s.metrics.speedIndex),
  };

  const rows = sites
    .map((s) => {
      return `<tr>
      <td style="text-align:left"><div class="slug">${s.slug}</div><div class="url">${s.url}</div></td>
      ${cell(s.scores.performance)}
      ${cell(s.scores.accessibility)}
      ${cell(s.scores["best-practices"])}
      ${cell(s.scores.seo)}
      <td>${fmt(s.display.fcp || (s.metrics.fcp != null ? s.metrics.fcp + " s" : null))}</td>
      <td>${fmt(s.display.lcp || (s.metrics.lcp != null ? s.metrics.lcp + " s" : null))}</td>
      <td>${fmt(s.display.tbt || (s.metrics.tbt != null ? Math.round(s.metrics.tbt) + " ms" : null))}</td>
      <td>${fmt(s.display.cls || (s.metrics.cls != null ? s.metrics.cls : null))}</td>
      <td>${fmt(s.display.speedIndex || (s.metrics.speedIndex != null ? s.metrics.speedIndex + " s" : null))}</td>
    </tr>`;
    })
    .join("\n");

  const generatedNote =
    sites.length === 0
      ? '<p class="empty">No Lighthouse JSON found in the results directory.</p>'
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Lighthouse Dashboard</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px;
    background: #0f1115; color: #e6e6e6;
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .sub { color: #8a8f98; margin-bottom: 28px; }
  .card {
    background: #171a21; border: 1px solid #242832; border-radius: 12px;
    padding: 20px; margin-bottom: 28px;
  }
  .card h2 { margin: 0 0 16px; font-size: 16px; font-weight: 600; }
  .chart-wrap { position: relative; height: 360px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #242832; }
  th { text-align: center; color: #8a8f98; font-weight: 600; position: sticky; top: 0; background: #171a21; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: center; color: #c8ccd4; }
  .slug { font-weight: 600; color: #e6e6e6; }
  .url { color: #6b7280; font-size: 11px; word-break: break-all; }
  .legend { display: flex; gap: 16px; margin-top: 12px; color: #8a8f98; font-size: 12px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .empty { color: #f39c12; }
</style>
</head>
<body>
  <h1>Lighthouse Dashboard</h1>
  <div class="sub">${sites.length} site(s) &middot; Chrome Canary &middot; performance / accessibility / best-practices / seo</div>
  ${generatedNote}

  <div class="card">
    <h2>Category scores (0–100, higher is better)</h2>
    <div class="chart-wrap"><canvas id="scoresChart"></canvas></div>
  </div>

  <div class="card">
    <h2>Timing metrics (seconds, lower is better)</h2>
    <div class="chart-wrap"><canvas id="timingChart"></canvas></div>
  </div>

  <div class="card">
    <h2>Summary</h2>
    <table>
      <thead>
        <tr>
          <th>Site</th><th>Perf</th><th>A11y</th><th>Best&nbsp;Prac.</th><th>SEO</th>
          <th>FCP</th><th>LCP</th><th>TBT</th><th>CLS</th><th>Speed&nbsp;Index</th>
        </tr>
      </thead>
      <tbody>
${rows}
      </tbody>
    </table>
    <div class="legend">
      <span><i class="dot" style="background:#2ecc71"></i> ≥ 90</span>
      <span><i class="dot" style="background:#f39c12"></i> 50–89</span>
      <span><i class="dot" style="background:#e74c3c"></i> &lt; 50</span>
      <span><i class="dot" style="background:#555"></i> n/a</span>
    </div>
  </div>

<script>
  const DATA = ${JSON.stringify(data)};

  const gridColor = "#242832";
  const tickColor = "#8a8f98";
  Chart.defaults.color = tickColor;
  Chart.defaults.borderColor = gridColor;

  if (DATA.labels.length) {
    new Chart(document.getElementById("scoresChart"), {
      type: "bar",
      data: {
        labels: DATA.labels,
        datasets: [
          { label: "Performance",    data: DATA.perf, backgroundColor: "#4e9af1" },
          { label: "Accessibility",  data: DATA.a11y, backgroundColor: "#2ecc71" },
          { label: "Best Practices", data: DATA.bp,   backgroundColor: "#f39c12" },
          { label: "SEO",            data: DATA.seo,  backgroundColor: "#9b59b6" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { grid: { color: gridColor } },
          y: { beginAtZero: true, max: 100, grid: { color: gridColor } },
        },
        plugins: { legend: { position: "top" } },
      },
    });

    new Chart(document.getElementById("timingChart"), {
      type: "bar",
      data: {
        labels: DATA.labels,
        datasets: [
          { label: "FCP (s)",         data: DATA.fcp, backgroundColor: "#4e9af1" },
          { label: "LCP (s)",         data: DATA.lcp, backgroundColor: "#e74c3c" },
          { label: "Speed Index (s)", data: DATA.si,  backgroundColor: "#f39c12" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: {
          x: { grid: { color: gridColor } },
          y: { beginAtZero: true, grid: { color: gridColor }, title: { display: true, text: "seconds" } },
        },
        plugins: { legend: { position: "top" } },
      },
    });
  }
</script>
</body>
</html>`;
}

const sites = loadAll(resultsDir);
fs.writeFileSync(outFile, buildHtml(sites));
console.log(`Wrote ${outFile} from ${sites.length} report(s) in ${resultsDir}/`);

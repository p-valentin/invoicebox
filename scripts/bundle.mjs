import fs from 'node:fs';
import path from 'node:path';
import { createZip } from '../src/zip.js';

const root = path.resolve('/home/vali/assistant/experiment-100');
const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function stripModuleSyntax(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(async\s+)?function|const|let|var|class)/gm, '');
}

async function build() {
  const css = read('styles.css');
  let html = read('index.html');

  // Combine all JS modules in topological order for zero-CORS file:// execution
  const parts = [
    read('src/zip.js'),
    read('src/ubl-parser.js'),
    read('src/xlsx-writer.js'),
    read('src/pdf-renderer.js'),
    read('src/samples.js'),
    read('src/i18n.js'),
    // Pro-unlocked offline edition for paying Gumroad buyers
    `const LICENSE_CONFIG = { GUMROAD_PRODUCT_ID: 'OFFLINE_PRO', GUMROAD_CHECKOUT_URL: '#', FREE_BATCH_LIMIT: 999999, PRICE_LABEL: 'PRO' };
     function getSavedLicense() { return { valid: true, key: 'OFFLINE-PRO' }; }
     function isProActive() { return true; }
     function clearLicense() {}
     async function verifyAndActivateLicense() { return { ok: true }; }`,
    read('src/app.js'),
  ];

  // Avoid name collision on helper `esc` across pdf-renderer.js and app.js by scoping cleanly
  const bundledJs = `(function() {\n"use strict";\n` +
    parts
      .map((src, idx) => {
        let s = stripModuleSyntax(src);
        if (idx === 3) {
          // pdf-renderer.js: rename local helpers to avoid collision with app.js
          s = s.replace(/\bfunction esc\b/g, 'function pdfEsc').replace(/\besc\(/g, 'pdfEsc(');
        }
        return `/* --- module ${idx} --- */\n${s}`;
      })
      .join('\n\n') +
    `\n})();`;

  // Syntax check bundled JS via Function constructor
  new Function(bundledJs);

  html = html
    .replace('<link rel="stylesheet" href="./styles.css" />', `<style>\n${css}\n</style>`)
    .replace('<script type="module" src="./src/app.js"></script>', `<script>\n${bundledJs}\n</script>`);

  const offlineHtmlPath = path.join(distDir, 'InvoiceBox-Pro-Offline.html');
  fs.writeFileSync(offlineHtmlPath, html, 'utf8');

  const readme = `InvoiceBox Pro (Offline Edition v1.0)
=====================================

Thank you for supporting InvoiceBox!

HOW TO USE (Mac / Windows / Linux)
----------------------------------
1. Double-click "InvoiceBox-Pro-Offline.html" to open it in any modern browser (Chrome, Firefox, Edge, Safari).
2. Drop any XML invoices or nested ANAF SPV / EU ZIP archives onto the page.
3. Switch between EN / RO in the top-right corner.
4. Click "Export 4-Sheet Excel (.xlsx)" or "Batch PDF Pack".

PRIVACY GUARANTEE
-----------------
This single HTML file contains the entire application. You can disconnect from the internet and it works identically — zero files are ever uploaded anywhere.

ONLINE VERSION
--------------
You also received a Gumroad license key in your receipt email. You can paste that key into the web version anytime to unlock Pro there as well.

DISCLAIMER
----------
Informational utility only — always verify exported totals against official XML records before filing with tax authorities.
`;

  const zipBytes = await createZip([
    { name: 'InvoiceBox-Pro-Offline.html', data: html },
    { name: 'README.txt', data: readme },
  ]);

  const zipPath = path.join(distDir, 'InvoiceBox-Pro-Offline-v1.0.zip');
  fs.writeFileSync(zipPath, zipBytes);

  // Clean 1280x720 Gumroad cover SVG
  const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#134e4a"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect x="64" y="64" width="1152" height="592" rx="20" fill="#ffffff" fill-opacity="0.04" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2"/>
  <rect x="108" y="108" width="54" height="54" rx="12" fill="#10b981"/>
  <text x="135" y="144" text-anchor="middle" font-family="ui-monospace, monospace" font-weight="800" font-size="24" fill="#052e16">IB</text>
  <text x="180" y="145" font-family="-apple-system, Inter, sans-serif" font-weight="800" font-size="32" fill="#ffffff">InvoiceBox Pro</text>
  <rect x="440" y="117" width="330" height="36" rx="18" fill="#10b981" fill-opacity="0.18" stroke="#10b981" stroke-opacity="0.5"/>
  <text x="605" y="140" text-anchor="middle" font-family="-apple-system, Inter, sans-serif" font-weight="700" font-size="16" fill="#6ee7b7">100% OFFLINE · ZERO UPLOADS</text>

  <text x="108" y="255" font-family="-apple-system, Inter, sans-serif" font-weight="800" font-size="54" fill="#ffffff">EU &amp; RO e-Invoice XML/ZIP</text>
  <text x="108" y="325" font-family="-apple-system, Inter, sans-serif" font-weight="800" font-size="54" fill="#6ee7b7">to 4-Sheet Excel &amp; PDF</text>

  <text x="108" y="388" font-family="-apple-system, Inter, sans-serif" font-size="24" fill="#cbd5e1">RO e-Factura (ANAF nested ZIPs) · Peppol BIS 3.0 · XRechnung · ZUGFeRD / CII</text>

  <g font-family="-apple-system, Inter, sans-serif" font-size="20" fill="#f8fafc">
    <rect x="108" y="445" width="320" height="140" rx="14" fill="#0f172a" fill-opacity="0.6" stroke="#334155"/>
    <text x="132" y="485" font-weight="700" fill="#6ee7b7">4-Sheet Excel (.xlsx)</text>
    <text x="132" y="520" font-size="17" fill="#cbd5e1">Summary, Line Items,</text>
    <text x="132" y="546" font-size="17" fill="#cbd5e1">VAT Breakdown &amp; Audit</text>

    <rect x="456" y="445" width="320" height="140" rx="14" fill="#0f172a" fill-opacity="0.6" stroke="#334155"/>
    <text x="480" y="485" font-weight="700" fill="#6ee7b7">Auto Audit Checks</text>
    <text x="480" y="520" font-size="17" fill="#cbd5e1">Catches duplicates, math</text>
    <text x="480" y="546" font-size="17" fill="#cbd5e1">errors &amp; keeps CUI zeros</text>

    <rect x="804" y="445" width="360" height="140" rx="14" fill="#0f172a" fill-opacity="0.6" stroke="#334155"/>
    <text x="828" y="485" font-weight="700" fill="#6ee7b7">Mac · Windows · Linux</text>
    <text x="828" y="520" font-size="17" fill="#cbd5e1">Single offline HTML file</text>
    <text x="828" y="546" font-size="17" fill="#cbd5e1">+ Web Pro key · €14 once</text>
  </g>
</svg>`;

  fs.writeFileSync(path.join(distDir, 'cover-1280x720.svg'), coverSvg, 'utf8');
  console.log(`Built:\n- ${offlineHtmlPath} (${html.length} bytes)\n- ${zipPath} (${zipBytes.length} bytes)\n- ${path.join(distDir, 'cover-1280x720.svg')}`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});

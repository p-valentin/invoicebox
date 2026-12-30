import { unpackRecursive } from './zip.js';
import { parseInvoiceXml, auditInvoices } from './ubl-parser.js';
import { buildInvoicesXlsx, buildSummaryCsv } from './xlsx-writer.js';
import { openPrintableWindow } from './pdf-renderer.js';
import { SAMPLE_XML_FILES } from './samples.js';
import { TRANSLATIONS } from './i18n.js';
import { LICENSE_CONFIG, isProActive, verifyAndActivateLicense } from './license.js';

const state = {
  lang: window.__INITIAL_LANG__ || 'en',
  allInvoices: [],
  skipped: [],
  errors: [],
  warnings: [],
  search: '',
  truncatedCount: 0,
};

const $ = (id) => document.getElementById(id);

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtNum(n) {
  return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function applyTranslations() {
  const dict = TRANSLATIONS[state.lang] || TRANSLATIONS.en;
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (window.__KEEP_HERO__ && (key === 'heroTitle' || key === 'heroSub')) return;
    if (dict[key]) el.textContent = dict[key];
  });
  $('search-input').placeholder = dict.searchPlaceholder;
  $('license-key-input').placeholder = dict.modalPlaceholder;
  $('lang-en')?.classList.toggle('active', state.lang === 'en');
  $('lang-ro')?.classList.toggle('active', state.lang === 'ro');
  $('lang-de')?.classList.toggle('active', state.lang === 'de');
  updateProUi();
}

function updateProUi() {
  const pro = isProActive();
  const dict = TRANSLATIONS[state.lang];
  const proBtn = $('pro-btn');
  proBtn.textContent = pro ? `✓ ${dict.proActive}` : dict.unlockPro;
  proBtn.classList.toggle('btn-accent', !pro);
  proBtn.classList.toggle('btn-primary', pro);
  $('xlsx-pro-tag').classList.toggle('hidden', pro);
  $('pdf-pro-tag').classList.toggle('hidden', pro);
  $('gumroad-buy-link').href = LICENSE_CONFIG.GUMROAD_CHECKOUT_URL;

  const limitBanner = $('limit-banner');
  if (!pro && state.truncatedCount > 0) {
    limitBanner.classList.remove('hidden');
  } else {
    limitBanner.classList.add('hidden');
  }
}

function getVisibleInvoices() {
  const pro = isProActive();
  const capped = pro ? state.allInvoices : state.allInvoices.slice(0, LICENSE_CONFIG.FREE_BATCH_LIMIT);
  const q = state.search.trim().toLowerCase();
  if (!q) return capped;
  return capped.filter((inv) =>
    [
      inv.id,
      inv.issueDate,
      inv.supplier.name,
      inv.supplier.taxId,
      inv.buyer.name,
      inv.buyer.taxId,
      inv.currency,
      inv.standard,
      inv.sourceFile,
    ]
      .join(' ')
      .toLowerCase()
      .includes(q)
  );
}

function render() {
  const pro = isProActive();
  state.truncatedCount = pro ? 0 : Math.max(0, state.allInvoices.length - LICENSE_CONFIG.FREE_BATCH_LIMIT);
  const activeBatch = pro ? state.allInvoices : state.allInvoices.slice(0, LICENSE_CONFIG.FREE_BATCH_LIMIT);
  state.warnings = auditInvoices(activeBatch);

  const hasData = state.allInvoices.length > 0 || state.skipped.length > 0 || state.errors.length > 0;
  $('results').classList.toggle('hidden', !hasData);
  $('clear-btn').classList.toggle('hidden', !hasData);

  if (!hasData) {
    updateProUi();
    return;
  }

  $('stat-count').textContent = pro
    ? String(state.allInvoices.length)
    : `${activeBatch.length}/${state.allInvoices.length}`;
  $('stat-skipped').textContent = String(state.skipped.length);
  $('stat-warnings').textContent = String(state.warnings.length + state.errors.length);

  // Totals grouped by currency
  const byCurr = new Map();
  for (const inv of activeBatch) {
    const sign = inv.isCredit ? -1 : 1;
    byCurr.set(inv.currency, (byCurr.get(inv.currency) || 0) + sign * inv.totals.taxInclusive);
  }
  const totalsText = [...byCurr.entries()]
    .map(([c, val]) => `${fmtNum(val)} ${c}`)
    .join(' · ');
  $('stat-totals').textContent = totalsText || '-';

  // Render table
  const visible = getVisibleInvoices();
  const tbody = $('invoice-tbody');
  const dict = TRANSLATIONS[state.lang];
  tbody.innerHTML = visible
    .map(
      (inv, idx) => `
      <tr>
        <td>
          <div class="mono"><strong>${esc(inv.id || '(no ID)')}</strong></div>
          ${inv.isCredit ? '<span class="pill credit">Credit Note</span>' : ''}
        </td>
        <td class="mono">${esc(inv.issueDate || '-')}</td>
        <td>
          <div><strong>${esc(inv.supplier.name || '-')}</strong></div>
          <div class="subtext mono">${esc(inv.supplier.taxId || 'no tax ID')}</div>
        </td>
        <td>
          <div>${esc(inv.buyer.name || '-')}</div>
          <div class="subtext mono">${esc(inv.buyer.taxId || '')}</div>
        </td>
        <td class="num mono">${fmtNum(inv.totals.taxExclusive)}</td>
        <td class="num mono">${fmtNum(inv.totals.taxAmount)}</td>
        <td class="num mono"><strong>${fmtNum(inv.totals.taxInclusive)} ${esc(inv.currency)}</strong></td>
        <td><span class="pill">${esc(inv.standard)}</span></td>
        <td class="num">
          <button class="btn btn-sm view-inv-btn" data-idx="${idx}" type="button">${esc(dict.viewBtn)}</button>
        </td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('.view-inv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inv = visible[Number(btn.dataset.idx)];
      if (inv) openPrintableWindow([inv], state.lang);
    });
  });

  // Render audit warnings + parse errors
  const auditEl = $('audit-list');
  const combined = [
    ...state.errors.map((e) => ({
      severity: 'error',
      code: 'PARSE_ERROR',
      message: `${e.file}: ${e.reason}`,
    })),
    ...state.warnings,
  ];

  if (combined.length === 0) {
    auditEl.innerHTML = `<div class="subtext">✓ ${esc(dict.auditClean)}</div>`;
  } else {
    auditEl.innerHTML = combined
      .map(
        (w) => `
        <div class="audit-item ${esc(w.severity)}">
          <span class="audit-code">${esc(w.code)}</span>
          <span>${esc(w.message)}</span>
        </div>`
      )
      .join('');
  }

  updateProUi();
}

async function ingestFiles(fileList) {
  const decoder = new TextDecoder('utf-8');
  for (const file of fileList) {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const unpacked = await unpackRecursive(file.name, buf);
      for (const item of unpacked) {
        if (!item.path.toLowerCase().endsWith('.xml')) continue;
        const xmlText = decoder.decode(item.data);
        const res = parseInvoiceXml(xmlText, item.path);
        if (res.status === 'ok') state.allInvoices.push(res.invoice);
        else if (res.status === 'skipped') state.skipped.push({ file: item.path, reason: res.reason });
        else state.errors.push({ file: item.path, reason: res.reason });
      }
    } catch (err) {
      state.errors.push({ file: file.name, reason: err.message || 'Failed to read file' });
    }
  }
  render();
}

function loadSamples() {
  state.allInvoices = [];
  state.skipped = [{ file: 'semnatura_55129034.xml', reason: 'Digital signature file (ANAF semnatura)' }];
  state.errors = [];
  for (const sample of SAMPLE_XML_FILES) {
    const res = parseInvoiceXml(sample.content, sample.name);
    if (res.status === 'ok') state.allInvoices.push(res.invoice);
  }
  render();
}

function openProModal() {
  $('license-msg').textContent = '';
  $('license-msg').className = 'form-msg';
  $('pro-modal').classList.add('open');
}

function closeProModal() {
  $('pro-modal').classList.remove('open');
}

// Wire events
$('lang-en')?.addEventListener('click', () => { window.__KEEP_HERO__ = false; state.lang = 'en'; applyTranslations(); render(); });
$('lang-ro')?.addEventListener('click', () => { window.__KEEP_HERO__ = false; state.lang = 'ro'; applyTranslations(); render(); });
$('lang-de')?.addEventListener('click', () => { window.__KEEP_HERO__ = false; state.lang = 'de'; applyTranslations(); render(); });

$('browse-btn').addEventListener('click', () => $('file-input').click());
$('file-input').addEventListener('change', (e) => {
  if (e.target.files?.length) ingestFiles(e.target.files);
  e.target.value = '';
});

$('sample-btn').addEventListener('click', loadSamples);
$('clear-btn').addEventListener('click', () => {
  state.allInvoices = [];
  state.skipped = [];
  state.errors = [];
  state.warnings = [];
  render();
});

const dz = $('dropzone');
dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
dz.addEventListener('drop', (e) => {
  e.preventDefault();
  dz.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) ingestFiles(e.dataTransfer.files);
});

$('search-input').addEventListener('input', (e) => {
  state.search = e.target.value;
  render();
});

$('export-xlsx-btn').addEventListener('click', async () => {
  if (!isProActive()) {
    openProModal();
    return;
  }
  const active = state.allInvoices;
  const bytes = await buildInvoicesXlsx(active, auditInvoices(active));
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadBlob(
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `InvoiceBox-Export-${dateStr}.xlsx`
  );
});

$('export-csv-btn').addEventListener('click', () => {
  const pro = isProActive();
  const active = pro ? state.allInvoices : state.allInvoices.slice(0, LICENSE_CONFIG.FREE_BATCH_LIMIT);
  const delim = (state.lang === 'ro' || state.lang === 'de') ? ';' : ',';
  const csv = buildSummaryCsv(active, delim);
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `InvoiceBox-Summary-${dateStr}.csv`);
});

$('export-pdf-btn').addEventListener('click', () => {
  if (!isProActive()) {
    openProModal();
    return;
  }
  openPrintableWindow(state.allInvoices, state.lang);
});

$('pro-btn').addEventListener('click', openProModal);
$('limit-unlock-btn').addEventListener('click', openProModal);
$('modal-close').addEventListener('click', closeProModal);
$('pro-modal').addEventListener('click', (e) => {
  if (e.target === $('pro-modal')) closeProModal();
});

$('activate-key-btn').addEventListener('click', async () => {
  const key = $('license-key-input').value;
  const msg = $('license-msg');
  msg.textContent = '...';
  msg.className = 'form-msg';
  const res = await verifyAndActivateLicense(key);
  if (res.ok) {
    msg.textContent = '✓ Pro unlocked!';
    msg.className = 'form-msg ok';
    render();
    setTimeout(closeProModal, 700);
  } else {
    msg.textContent = res.error;
    msg.className = 'form-msg err';
  }
});

applyTranslations();
render();

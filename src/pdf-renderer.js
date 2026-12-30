// Clean accounting-grade printable HTML / PDF renderer (single invoice or batch pack)

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n, currency = '') {
  const num = Number(n) || 0;
  return `${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency ? ' ' + esc(currency) : ''}`;
}

export function renderInvoiceHtml(inv, lang = 'en') {
  const L = lang === 'ro'
    ? {
        supplier: 'Furnizor',
        buyer: 'Client',
        issueDate: 'Data emiterii',
        dueDate: 'Scadență',
        taxId: 'CUI / CIF',
        iban: 'IBAN',
        ref: 'Referință',
        item: 'Produs / Serviciu',
        qty: 'Cant.',
        unitPrice: 'Preț unitar',
        vatPct: 'TVA %',
        lineNet: 'Valoare netă',
        lineVat: 'TVA',
        netTotal: 'Total fără TVA',
        vatTotal: 'Total TVA',
        grossTotal: 'Total de plată',
        vatBreakdown: 'Defalcare TVA',
        notes: 'Mențiuni',
      }
    : lang === 'de'
    ? {
        supplier: 'Lieferant',
        buyer: 'Empfänger',
        issueDate: 'Rechnungsdatum',
        dueDate: 'Fällig am',
        taxId: 'USt-IdNr. / Steuernr.',
        iban: 'IBAN',
        ref: 'Leitweg-ID / Ref.',
        item: 'Leistung / Position',
        qty: 'Menge',
        unitPrice: 'Einzelpreis',
        vatPct: 'USt. %',
        lineNet: 'Netto',
        lineVat: 'USt.',
        netTotal: 'Nettosumme',
        vatTotal: 'Umsatzsteuer',
        grossTotal: 'Gesamtbetrag',
        vatBreakdown: 'USt.-Aufschlüsselung',
        notes: 'Hinweise',
      }
    : {
        supplier: 'Supplier',
        buyer: 'Customer',
        issueDate: 'Issue Date',
        dueDate: 'Due Date',
        taxId: 'Tax ID / VAT',
        iban: 'IBAN',
        ref: 'Reference',
        item: 'Item / Description',
        qty: 'Qty',
        unitPrice: 'Unit Price',
        vatPct: 'VAT %',
        lineNet: 'Net',
        lineVat: 'VAT',
        netTotal: 'Subtotal (Net)',
        vatTotal: 'VAT Total',
        grossTotal: 'Total Payable',
        vatBreakdown: 'VAT Breakdown',
        notes: 'Notes',
      };

  const linesHtml = inv.lines
    .map(
      (ln) => `
      <tr>
        <td class="mono muted">${esc(ln.lineId)}</td>
        <td>
          <strong>${esc(ln.name)}</strong>
          ${ln.description ? `<div class="sub">${esc(ln.description)}</div>` : ''}
        </td>
        <td class="num mono">${esc(ln.quantity)} ${esc(ln.unit)}</td>
        <td class="num mono">${fmt(ln.unitPrice)}</td>
        <td class="num mono">${ln.vatPercent}%</td>
        <td class="num mono">${fmt(ln.lineNet)}</td>
        <td class="num mono">${fmt(ln.lineVat)}</td>
      </tr>`
    )
    .join('');

  const vatHtml = inv.taxBreakdown.length
    ? `<div class="vat-box">
        <div class="label">${L.vatBreakdown}</div>
        <table>
          <thead><tr><th>Cat</th><th>Rate</th><th class="num">Base</th><th class="num">VAT</th></tr></thead>
          <tbody>
            ${inv.taxBreakdown
              .map(
                (t) => `<tr>
                  <td>${esc(t.category)}</td>
                  <td class="mono">${t.percent}%</td>
                  <td class="num mono">${fmt(t.taxableAmount, inv.currency)}</td>
                  <td class="num mono">${fmt(t.taxAmount, inv.currency)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    : '';

  return `
  <article class="inv-sheet">
    <header class="inv-head">
      <div>
        <div class="badge ${inv.isCredit ? 'credit' : ''}">${esc(inv.docType)} · ${esc(inv.standard)}</div>
        <h1>#${esc(inv.id || 'N/A')}</h1>
      </div>
      <div class="meta">
        <div><span>${L.issueDate}:</span> <strong class="mono">${esc(inv.issueDate || '-')}</strong></div>
        <div><span>${L.dueDate}:</span> <strong class="mono">${esc(inv.dueDate || '-')}</strong></div>
        ${inv.buyerRef ? `<div><span>${L.ref}:</span> <strong class="mono">${esc(inv.buyerRef)}</strong></div>` : ''}
      </div>
    </header>

    <section class="parties">
      <div class="party">
        <div class="label">${L.supplier}</div>
        <div class="pname">${esc(inv.supplier.name || '-')}</div>
        <div class="pmeta mono">${L.taxId}: ${esc(inv.supplier.taxId || '-')}</div>
        <div class="pmeta">${esc(inv.supplier.address || '-')}</div>
        ${inv.iban ? `<div class="pmeta mono">${L.iban}: ${esc(inv.iban)}</div>` : ''}
      </div>
      <div class="party">
        <div class="label">${L.buyer}</div>
        <div class="pname">${esc(inv.buyer.name || '-')}</div>
        <div class="pmeta mono">${L.taxId}: ${esc(inv.buyer.taxId || '-')}</div>
        <div class="pmeta">${esc(inv.buyer.address || '-')}</div>
      </div>
    </section>

    <table class="lines">
      <thead>
        <tr>
          <th>#</th>
          <th>${L.item}</th>
          <th class="num">${L.qty}</th>
          <th class="num">${L.unitPrice}</th>
          <th class="num">${L.vatPct}</th>
          <th class="num">${L.lineNet}</th>
          <th class="num">${L.lineVat}</th>
        </tr>
      </thead>
      <tbody>${linesHtml}</tbody>
    </table>

    <section class="bottom-grid">
      <div>
        ${vatHtml}
        ${inv.notes.length ? `<div class="notes"><div class="label">${L.notes}</div><p>${esc(inv.notes.join(' · '))}</p></div>` : ''}
      </div>
      <div class="totals">
        <div class="trow"><span>${L.netTotal}</span><strong class="mono">${fmt(inv.totals.taxExclusive, inv.currency)}</strong></div>
        <div class="trow"><span>${L.vatTotal}</span><strong class="mono">${fmt(inv.totals.taxAmount, inv.currency)}</strong></div>
        <div class="trow grand"><span>${L.grossTotal}</span><strong class="mono">${fmt(inv.totals.payable, inv.currency)}</strong></div>
      </div>
    </section>

    <footer class="inv-foot">
      <span>Generated locally by InvoiceBox · Source: ${esc(inv.sourceFile)}</span>
    </footer>
  </article>`;
}

export function openPrintableWindow(invoices, lang = 'en') {
  const sheets = invoices.map((inv) => renderInvoiceHtml(inv, lang)).join('\n');
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"/>
<title>InvoiceBox — ${invoices.length === 1 ? `Invoice ${esc(invoices[0].id)}` : `${invoices.length} Invoices PDF Pack`}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; color: #0f172a; margin: 0; background: #f1f5f9; }
  .toolbar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; }
  .toolbar button { background: #10b981; color: #052e16; border: 0; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }
  .inv-sheet { background: #fff; max-width: 210mm; margin: 20px auto; padding: 18mm 16mm; box-shadow: 0 2px 12px rgba(0,0,0,0.08); page-break-after: always; }
  .inv-sheet:last-child { page-break-after: auto; }
  .inv-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
  .inv-head h1 { margin: 6px 0 0; font-size: 24px; }
  .badge { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; background: #e2e8f0; color: #1e293b; padding: 3px 8px; border-radius: 4px; }
  .badge.credit { background: #fee2e2; color: #991b1b; }
  .meta { text-align: right; font-size: 12px; line-height: 1.7; }
  .meta span { color: #64748b; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
  .party { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; }
  .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #64748b; margin-bottom: 4px; }
  .pname { font-weight: 700; font-size: 14px; margin-bottom: 4px; }
  .pmeta { font-size: 12px; color: #334155; line-height: 1.45; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  table.lines th { text-align: left; background: #0f172a; color: #fff; padding: 8px; font-size: 11px; }
  table.lines td { padding: 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
  .num { text-align: right; white-space: nowrap; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .muted { color: #64748b; }
  .bottom-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; margin-top: 20px; align-items: start; }
  .vat-box table th, .vat-box table td { padding: 5px 6px; border-bottom: 1px solid #e2e8f0; font-size: 11px; }
  .vat-box table th { text-align: left; color: #475569; }
  .notes { margin-top: 12px; font-size: 11px; color: #475569; }
  .totals { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; }
  .trow { display: flex; justify-content: space-between; padding: 5px 0; font-size: 13px; }
  .trow.grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; font-size: 15px; }
  .inv-foot { margin-top: 24px; padding-top: 8px; border-top: 1px dashed #cbd5e1; font-size: 10px; color: #64748b; }
  @media print {
    body { background: #fff; }
    .toolbar { display: none; }
    .inv-sheet { margin: 0; padding: 0; box-shadow: none; max-width: none; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>InvoiceBox</strong> — Ready to print or Save as PDF (${invoices.length} document${invoices.length === 1 ? '' : 's'})</span>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
  ${sheets}
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

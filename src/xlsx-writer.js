// Zero-dependency OOXML (.xlsx) multi-sheet workbook writer + UTF-8 BOM CSV exporter
// Forces text type (inlineStr) for IDs, Tax IDs/CUI, IBANs so Excel never strips leading zeros.

import { createZip } from './zip.js';

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Strip illegal XML 1.0 control chars
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function colLetter(index) {
  let n = index + 1;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

/**
 * Build a worksheet XML string.
 * columns: [{ header, key, type: 'text' | 'number' | 'percent', width }]
 * rows: array of plain objects
 */
function buildSheetXml(columns, rows) {
  const colsXml = columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 16}" customWidth="1"/>`)
    .join('');

  // Row 1: Header (style 1 = bold dark header)
  const headerCells = columns
    .map((c, idx) => `<c r="${colLetter(idx)}1" t="inlineStr" s="1"><is><t>${escapeXml(c.header)}</t></is></c>`)
    .join('');
  const rowXmls = [`<row r="1" ht="24" customHeight="1">${headerCells}</row>`];

  rows.forEach((row, rIdx) => {
    const excelRow = rIdx + 2;
    const cells = columns
      .map((c, cIdx) => {
        const ref = `${colLetter(cIdx)}${excelRow}`;
        const raw = row[c.key];
        if (c.type === 'number' && typeof raw === 'number' && Number.isFinite(raw)) {
          return `<c r="${ref}" s="2"><v>${raw}</v></c>`;
        }
        if (c.type === 'int' && typeof raw === 'number' && Number.isFinite(raw)) {
          return `<c r="${ref}" s="3"><v>${raw}</v></c>`;
        }
        if (c.type === 'percent' && typeof raw === 'number' && Number.isFinite(raw)) {
          return `<c r="${ref}" s="4"><v>${raw}</v></c>`;
        }
        // Always inlineStr for text/CUI/IBAN/Invoice IDs so leading zeros are preserved
        const txt = raw === null || raw === undefined ? '' : String(raw);
        return `<c r="${ref}" t="inlineStr" s="0"><is><t xml:space="preserve">${escapeXml(txt)}</t></is></c>`;
      })
      .join('');
    rowXmls.push(`<row r="${excelRow}">${cells}</row>`);
  });

  const lastCol = colLetter(Math.max(0, columns.length - 1));
  const lastRow = Math.max(1, rows.length + 1);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="19"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmls.join('')}</sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
    <numFmt numFmtId="165" formatCode="0.00&quot;%&quot;"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF111827"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

/**
 * Generate a 4-sheet Excel (.xlsx) Uint8Array from parsed invoices & audit warnings.
 */
export async function buildInvoicesXlsx(invoices, warnings = []) {
  const summaryCols = [
    { header: 'Type', key: 'docType', type: 'text', width: 13 },
    { header: 'Invoice No', key: 'id', type: 'text', width: 18 },
    { header: 'Issue Date', key: 'issueDate', type: 'text', width: 13 },
    { header: 'Due Date', key: 'dueDate', type: 'text', width: 13 },
    { header: 'Supplier Name', key: 'supplierName', type: 'text', width: 28 },
    { header: 'Supplier Tax ID / CUI', key: 'supplierTaxId', type: 'text', width: 20 },
    { header: 'Buyer Name', key: 'buyerName', type: 'text', width: 26 },
    { header: 'Buyer Tax ID / CUI', key: 'buyerTaxId', type: 'text', width: 18 },
    { header: 'Currency', key: 'currency', type: 'text', width: 10 },
    { header: 'Net Amount', key: 'net', type: 'number', width: 15 },
    { header: 'VAT Amount', key: 'vat', type: 'number', width: 14 },
    { header: 'Gross Total', key: 'gross', type: 'number', width: 15 },
    { header: 'Payable', key: 'payable', type: 'number', width: 15 },
    { header: 'IBAN', key: 'iban', type: 'text', width: 28 },
    { header: 'Standard', key: 'standard', type: 'text', width: 22 },
    { header: 'Lines', key: 'lineCount', type: 'int', width: 8 },
    { header: 'Source File', key: 'sourceFile', type: 'text', width: 32 },
  ];

  const summaryRows = invoices.map((inv) => ({
    docType: inv.docType,
    id: inv.id,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    supplierName: inv.supplier.name,
    supplierTaxId: inv.supplier.taxId,
    buyerName: inv.buyer.name,
    buyerTaxId: inv.buyer.taxId,
    currency: inv.currency,
    net: inv.totals.taxExclusive,
    vat: inv.totals.taxAmount,
    gross: inv.totals.taxInclusive,
    payable: inv.totals.payable,
    iban: inv.iban,
    standard: inv.standard,
    lineCount: inv.lines.length,
    sourceFile: inv.sourceFile,
  }));

  const lineCols = [
    { header: 'Invoice No', key: 'invoiceId', type: 'text', width: 18 },
    { header: 'Issue Date', key: 'issueDate', type: 'text', width: 13 },
    { header: 'Supplier', key: 'supplierName', type: 'text', width: 26 },
    { header: 'Line #', key: 'lineId', type: 'text', width: 9 },
    { header: 'Item Name', key: 'name', type: 'text', width: 34 },
    { header: 'Description', key: 'description', type: 'text', width: 30 },
    { header: 'Qty', key: 'quantity', type: 'number', width: 10 },
    { header: 'Unit', key: 'unit', type: 'text', width: 8 },
    { header: 'Unit Price', key: 'unitPrice', type: 'number', width: 14 },
    { header: 'Line Net', key: 'lineNet', type: 'number', width: 14 },
    { header: 'VAT %', key: 'vatPercent', type: 'percent', width: 10 },
    { header: 'Line VAT', key: 'lineVat', type: 'number', width: 14 },
    { header: 'Line Gross', key: 'lineGross', type: 'number', width: 14 },
    { header: 'Currency', key: 'currency', type: 'text', width: 10 },
  ];

  const lineRows = [];
  for (const inv of invoices) {
    for (const ln of inv.lines) {
      lineRows.push({
        invoiceId: inv.id,
        issueDate: inv.issueDate,
        supplierName: inv.supplier.name,
        lineId: ln.lineId,
        name: ln.name,
        description: ln.description,
        quantity: ln.quantity,
        unit: ln.unit,
        unitPrice: ln.unitPrice,
        lineNet: ln.lineNet,
        vatPercent: ln.vatPercent,
        lineVat: ln.lineVat,
        lineGross: ln.lineGross,
        currency: inv.currency,
      });
    }
  }

  const vatCols = [
    { header: 'Invoice No', key: 'invoiceId', type: 'text', width: 18 },
    { header: 'Issue Date', key: 'issueDate', type: 'text', width: 13 },
    { header: 'Supplier', key: 'supplierName', type: 'text', width: 26 },
    { header: 'Supplier Tax ID', key: 'supplierTaxId', type: 'text', width: 18 },
    { header: 'Currency', key: 'currency', type: 'text', width: 10 },
    { header: 'VAT Category', key: 'category', type: 'text', width: 14 },
    { header: 'VAT Rate %', key: 'percent', type: 'percent', width: 12 },
    { header: 'Taxable Base', key: 'taxableAmount', type: 'number', width: 15 },
    { header: 'VAT Amount', key: 'taxAmount', type: 'number', width: 15 },
    { header: 'Exemption Reason', key: 'exemptionReason', type: 'text', width: 32 },
  ];

  const vatRows = [];
  for (const inv of invoices) {
    for (const tb of inv.taxBreakdown) {
      vatRows.push({
        invoiceId: inv.id,
        issueDate: inv.issueDate,
        supplierName: inv.supplier.name,
        supplierTaxId: inv.supplier.taxId,
        currency: inv.currency,
        category: tb.category,
        percent: tb.percent,
        taxableAmount: tb.taxableAmount,
        taxAmount: tb.taxAmount,
        exemptionReason: tb.exemptionReason,
      });
    }
  }

  const auditCols = [
    { header: 'Severity', key: 'severity', type: 'text', width: 12 },
    { header: 'Code', key: 'code', type: 'text', width: 24 },
    { header: 'Invoice No', key: 'invoiceId', type: 'text', width: 18 },
    { header: 'Supplier', key: 'supplier', type: 'text', width: 26 },
    { header: 'Message', key: 'message', type: 'text', width: 58 },
    { header: 'Source File', key: 'file', type: 'text', width: 30 },
  ];

  const auditRows = warnings.length
    ? warnings.map((w) => ({
        severity: w.severity.toUpperCase(),
        code: w.code,
        invoiceId: w.invoiceId,
        supplier: w.supplier,
        message: w.message,
        file: w.file,
      }))
    : [{ severity: 'OK', code: 'NO_ISSUES', invoiceId: '-', supplier: '-', message: 'All invoices passed duplicate and math checks.', file: '-' }];

  const sheets = [
    { name: 'Summary', xml: buildSheetXml(summaryCols, summaryRows) },
    { name: 'Line Items', xml: buildSheetXml(lineCols, lineRows) },
    { name: 'VAT Breakdown', xml: buildSheetXml(vatCols, vatRows) },
    { name: 'Audit Warnings', xml: buildSheetXml(auditCols, auditRows) },
  ];

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const files = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: STYLES_XML },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ];

  return createZip(files);
}

/**
 * Generate a UTF-8 BOM CSV string (safe for Excel Romania/EU; defaults to comma or semicolon).
 */
export function buildSummaryCsv(invoices, delimiter = ',') {
  const headers = [
    'Type', 'Invoice No', 'Issue Date', 'Due Date', 'Supplier Name', 'Supplier Tax ID',
    'Buyer Name', 'Buyer Tax ID', 'Currency', 'Net', 'VAT', 'Gross', 'Payable', 'IBAN', 'Standard', 'Source File',
  ];
  const esc = (v) => {
    const s = String(v ?? '');
    if (s.includes(delimiter) || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(esc).join(delimiter)];
  for (const inv of invoices) {
    lines.push(
      [
        inv.docType, inv.id, inv.issueDate, inv.dueDate,
        inv.supplier.name, inv.supplier.taxId,
        inv.buyer.name, inv.buyer.taxId,
        inv.currency,
        inv.totals.taxExclusive.toFixed(2),
        inv.totals.taxAmount.toFixed(2),
        inv.totals.taxInclusive.toFixed(2),
        inv.totals.payable.toFixed(2),
        inv.iban, inv.standard, inv.sourceFile,
      ]
        .map(esc)
        .join(delimiter)
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

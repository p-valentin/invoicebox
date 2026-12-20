import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createZip, readZip, unpackRecursive } from '../src/zip.js';
import { parseInvoiceXml, auditInvoices } from '../src/ubl-parser.js';
import { buildInvoicesXlsx, buildSummaryCsv } from '../src/xlsx-writer.js';
import { SAMPLE_XML_FILES } from '../src/samples.js';

async function run() {
  console.log('1. Testing nested ANAF-style ZIP creation & recursive unpack...');
  const innerZip = await createZip([
    { name: '55129034.xml', data: SAMPLE_XML_FILES[0].content },
    { name: 'semnatura_55129034.xml', data: '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo/></Signature>' },
  ]);
  const outerZip = await createZip([
    { name: 'anaf-batch-dec-2026/55129034.zip', data: innerZip },
    { name: 'anaf-batch-dec-2026/DE-XRechnung-CII-8841.xml', data: SAMPLE_XML_FILES[1].content },
    { name: 'anaf-batch-dec-2026/Peppol-BE-CreditNote-99.xml', data: SAMPLE_XML_FILES[2].content },
    { name: 'anaf-batch-dec-2026/dup.xml', data: SAMPLE_XML_FILES[3].content },
  ]);

  const extracted = await unpackRecursive('december-2026.zip', outerZip);
  assert.equal(extracted.length, 5, 'Should unpack 5 leaf XML files from nested ZIPs');

  console.log('2. Testing UBL 2.1 (RO e-Factura + Peppol CreditNote) & CII (XRechnung) parsing...');
  const decoder = new TextDecoder('utf-8');
  const invoices = [];
  const skipped = [];

  for (const item of extracted) {
    const res = parseInvoiceXml(decoder.decode(item.data), item.path);
    if (res.status === 'ok') invoices.push(res.invoice);
    else if (res.status === 'skipped') skipped.push(res);
    else throw new Error(`Unexpected parse error on ${item.path}: ${res.reason}`);
  }

  assert.equal(invoices.length, 4, 'Should parse 4 invoices');
  assert.equal(skipped.length, 1, 'Should skip 1 ANAF semnatura XML');

  const ro = invoices.find((i) => i.id === 'TM-2026-00412' && i.lines.length === 2);
  assert.ok(ro, 'RO e-Factura found');
  assert.equal(ro.standard, 'RO e-Factura (CIUS-RO)');
  assert.equal(ro.supplier.taxId, 'RO00482915');
  assert.equal(ro.totals.taxInclusive, 3328.33);
  assert.equal(ro.taxBreakdown.length, 2);

  const de = invoices.find((i) => i.id === 'XR-2026-8841');
  assert.ok(de, 'DE XRechnung CII found');
  assert.equal(de.issueDate, '2026-12-15');
  assert.equal(de.totals.taxInclusive, 1356.6);
  assert.equal(de.iban, 'DE89370400440532013000');

  const be = invoices.find((i) => i.id === 'CN-BE-2026-0099');
  assert.ok(be && be.isCredit, 'BE Peppol CreditNote flagged as credit');

  console.log('3. Testing accounting audit engine...');
  const warnings = auditInvoices(invoices);
  const codes = new Set(warnings.map((w) => w.code));
  assert.ok(codes.has('DUPLICATE_INVOICE'), 'Should catch duplicate invoice');
  assert.ok(codes.has('GROSS_TOTAL_MISMATCH'), 'Should catch gross total mismatch (2400 + 456 != 2900)');
  assert.ok(codes.has('CREDIT_NOTE'), 'Should flag credit note');

  console.log('4. Testing 4-sheet OOXML .xlsx writer & round-trip integrity...');
  const xlsxBytes = await buildInvoicesXlsx(invoices, warnings);
  fs.writeFileSync('/home/vali/assistant/experiment-100/tests/sample-output.xlsx', xlsxBytes);

  const xlsxEntries = await readZip(xlsxBytes);
  const entryNames = xlsxEntries.map((e) => e.name);
  for (const required of [
    '[Content_Types].xml',
    '_rels/.rels',
    'xl/workbook.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/styles.xml',
    'xl/worksheets/sheet1.xml',
    'xl/worksheets/sheet2.xml',
    'xl/worksheets/sheet3.xml',
    'xl/worksheets/sheet4.xml',
  ]) {
    assert.ok(entryNames.includes(required), `Missing ${required} in .xlsx`);
  }

  const sheet1Xml = decoder.decode(xlsxEntries.find((e) => e.name === 'xl/worksheets/sheet1.xml').data);
  assert.ok(sheet1Xml.includes('t="inlineStr"') && sheet1Xml.includes('RO00482915'), 'CUI leading zeros preserved as inlineStr');
  assert.ok(sheet1Xml.includes('DE89370400440532013000'), 'IBAN preserved');

  console.log('5. Testing CSV export...');
  const csv = buildSummaryCsv(invoices, ';');
  assert.ok(csv.startsWith('\uFEFF'), 'CSV starts with UTF-8 BOM');
  assert.ok(csv.includes('BANAT CLOUD SYSTEMS SRL'), 'CSV includes supplier');

  console.log('ALL TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

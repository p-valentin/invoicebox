// Universal EN 16931 e-Invoice XML Parser (UBL 2.1 Invoice/CreditNote + UN/CEFACT CII)
// Supports RO e-Factura (CIUS-RO), Peppol BIS 3.0, German XRechnung, ZUGFeRD / Factur-X XML.
// Works in both Browser (DOMParser) and Node.js (built-in minimal XML tree fallback for CLI tests).

function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

/**
 * Lightweight, spec-safe XML tree parser used when DOMParser isn't available (Node.js)
 * or directly as a consistent namespace-agnostic parser across all environments.
 */
export function parseXmlTree(xmlString) {
  // Strip BOM, XML declaration, comments, DOCTYPE
  const clean = xmlString
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const root = { tag: '__root__', local: '__root__', attrs: {}, children: [], text: '' };
  const stack = [root];

  const tokenRe = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([^\s/>]+)([\s\S]*?)(\/?)>|([^<]+)/g;
  let match;

  while ((match = tokenRe.exec(clean)) !== null) {
    const [, cdata, closing, rawTag, rawAttrs, selfClosing, text] = match;
    const current = stack[stack.length - 1];

    if (cdata !== undefined) {
      current.text += cdata;
    } else if (text !== undefined) {
      current.text += decodeXmlEntities(text);
    } else if (closing) {
      const localClose = rawTag.includes(':') ? rawTag.split(':').pop() : rawTag;
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].local === localClose) {
          stack.length = i;
          break;
        }
      }
    } else if (rawTag) {
      const local = rawTag.includes(':') ? rawTag.split(':').pop() : rawTag;
      const attrs = {};
      if (rawAttrs) {
        const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am;
        while ((am = attrRe.exec(rawAttrs)) !== null) {
          const attrLocal = am[1].includes(':') ? am[1].split(':').pop() : am[1];
          attrs[attrLocal] = decodeXmlEntities(am[2] ?? am[3] ?? '');
        }
      }
      const node = { tag: rawTag, local, attrs, children: [], text: '' };
      current.children.push(node);
      if (!selfClosing) {
        stack.push(node);
      }
    }
  }

  return root.children[0] || null;
}

function child(node, ...path) {
  let cur = node;
  for (const name of path) {
    if (!cur) return null;
    cur = cur.children.find((c) => c.local === name) || null;
  }
  return cur;
}

function children(node, name) {
  if (!node) return [];
  return node.children.filter((c) => c.local === name);
}

function textOf(node, ...path) {
  const el = path.length ? child(node, ...path) : node;
  return el ? el.text.trim() : '';
}

function numOf(node, ...path) {
  const t = textOf(node, ...path);
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function formatDate(raw) {
  if (!raw) return '';
  const trimmed = raw.trim();
  // Handle YYYYMMDD (CII format 102)
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  return trimmed.slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseUblParty(partyNode) {
  if (!partyNode) return { name: '', taxId: '', regId: '', address: '', city: '', country: '', email: '' };
  const name =
    textOf(partyNode, 'PartyLegalEntity', 'RegistrationName') ||
    textOf(partyNode, 'PartyName', 'Name') ||
    '';
  const taxId =
    textOf(partyNode, 'PartyTaxScheme', 'CompanyID') ||
    textOf(partyNode, 'PartyLegalEntity', 'CompanyID') ||
    textOf(partyNode, 'PartyIdentification', 'ID') ||
    '';
  const regId = textOf(partyNode, 'PartyLegalEntity', 'CompanyID') || '';

  const addr = child(partyNode, 'PostalAddress');
  const street = textOf(addr, 'StreetName');
  const extra = textOf(addr, 'AdditionalStreetName');
  const city = textOf(addr, 'CityName');
  const zip = textOf(addr, 'PostalZone');
  const subentity = textOf(addr, 'CountrySubentity');
  const country = textOf(addr, 'Country', 'IdentificationCode');
  const address = [street, extra, city, subentity, zip, country].filter(Boolean).join(', ');
  const email = textOf(partyNode, 'Contact', 'ElectronicMail') || textOf(partyNode, 'EndpointID') || '';

  return { name, taxId, regId, address, city, country, email };
}

function parseUbl(root, fileName) {
  const isCreditNote = root.local === 'CreditNote';
  const docTypeCode = textOf(root, isCreditNote ? 'CreditNoteTypeCode' : 'InvoiceTypeCode') || (isCreditNote ? '381' : '380');
  const isCredit = isCreditNote || docTypeCode === '381' || docTypeCode === '384';

  const id = textOf(root, 'ID');
  const issueDate = formatDate(textOf(root, 'IssueDate'));
  const dueDate = formatDate(textOf(root, 'DueDate') || textOf(root, 'PaymentMeans', 'PaymentDueDate'));
  const currency = textOf(root, 'DocumentCurrencyCode') || 'EUR';
  const buyerRef = textOf(root, 'BuyerReference') || textOf(root, 'OrderReference', 'ID');
  const notes = children(root, 'Note').map((n) => n.text.trim()).filter(Boolean);

  const customization = textOf(root, 'CustomizationID');
  let standard = 'UBL 2.1';
  if (/cius-ro/i.test(customization)) standard = 'RO e-Factura (CIUS-RO)';
  else if (/xrechnung/i.test(customization)) standard = 'XRechnung (UBL)';
  else if (/peppol/i.test(customization)) standard = 'Peppol BIS 3.0';

  const supplier = parseUblParty(child(root, 'AccountingSupplierParty', 'Party'));
  const buyer = parseUblParty(child(root, 'AccountingCustomerParty', 'Party'));

  const paymentMeans = child(root, 'PaymentMeans');
  const iban = textOf(paymentMeans, 'PayeeFinancialAccount', 'ID');
  const paymentId = textOf(paymentMeans, 'PaymentID');

  const totalsNode = child(root, 'LegalMonetaryTotal');
  const lineExt = numOf(totalsNode, 'LineExtensionAmount');
  const taxExcl = numOf(totalsNode, 'TaxExclusiveAmount') ?? lineExt ?? 0;
  const taxIncl = numOf(totalsNode, 'TaxInclusiveAmount') ?? 0;
  const prepaid = numOf(totalsNode, 'PrepaidAmount') ?? 0;
  const payable = numOf(totalsNode, 'PayableAmount') ?? round2(taxIncl - prepaid);

  // Tax Totals & Subtotals
  const taxTotalNode = children(root, 'TaxTotal')[0] || null;
  const taxAmount = numOf(taxTotalNode, 'TaxAmount') ?? round2(taxIncl - taxExcl);
  const taxBreakdown = children(taxTotalNode, 'TaxSubtotal').map((st) => ({
    taxableAmount: numOf(st, 'TaxableAmount') ?? 0,
    taxAmount: numOf(st, 'TaxAmount') ?? 0,
    category: textOf(st, 'TaxCategory', 'ID') || 'S',
    percent: numOf(st, 'TaxCategory', 'Percent') ?? 0,
    exemptionReason: textOf(st, 'TaxCategory', 'TaxExemptionReason') || '',
  }));

  // Line items
  const lineTag = isCreditNote ? 'CreditNoteLine' : 'InvoiceLine';
  const qtyTag = isCreditNote ? 'CreditedQuantity' : 'InvoicedQuantity';
  const lines = children(root, lineTag).map((ln, idx) => {
    const qtyNode = child(ln, qtyTag);
    const quantity = numOf(qtyNode) ?? 1;
    const unit = qtyNode?.attrs?.unitCode || 'EA';
    const lineNet = numOf(ln, 'LineExtensionAmount') ?? 0;
    const item = child(ln, 'Item');
    const name = textOf(item, 'Name') || textOf(item, 'Description') || `Line ${idx + 1}`;
    const description = textOf(item, 'Description');
    const vatPercent = numOf(item, 'ClassifiedTaxCategory', 'Percent') ?? 0;
    const vatCategory = textOf(item, 'ClassifiedTaxCategory', 'ID') || 'S';
    const unitPrice = numOf(ln, 'Price', 'PriceAmount') ?? (quantity ? round2(lineNet / quantity) : 0);
    const lineVat = round2((lineNet * vatPercent) / 100);

    return {
      lineId: textOf(ln, 'ID') || String(idx + 1),
      name,
      description: description !== name ? description : '',
      quantity,
      unit,
      unitPrice,
      lineNet,
      vatPercent,
      vatCategory,
      lineVat,
      lineGross: round2(lineNet + lineVat),
    };
  });

  // Allowances / Charges at document level
  const docCharges = children(root, 'AllowanceCharge').map((ac) => {
    const isCharge = textOf(ac, 'ChargeIndicator').toLowerCase() === 'true';
    const amt = numOf(ac, 'Amount') ?? 0;
    return isCharge ? amt : -amt;
  });
  const netAdjustments = round2(docCharges.reduce((a, b) => a + b, 0));

  return {
    sourceFile: fileName,
    standard,
    docType: isCredit ? 'Credit Note' : 'Invoice',
    docTypeCode,
    isCredit,
    id,
    issueDate,
    dueDate,
    currency,
    buyerRef,
    iban,
    paymentId,
    notes,
    supplier,
    buyer,
    totals: {
      lineExtension: lineExt ?? round2(lines.reduce((s, l) => s + l.lineNet, 0)),
      netAdjustments,
      taxExclusive: taxExcl,
      taxAmount,
      taxInclusive: taxIncl || round2(taxExcl + taxAmount),
      prepaid,
      payable,
    },
    taxBreakdown,
    lines,
  };
}

function parseCiiParty(partyNode) {
  if (!partyNode) return { name: '', taxId: '', regId: '', address: '', city: '', country: '', email: '' };
  const name = textOf(partyNode, 'Name');
  const taxRegs = children(partyNode, 'SpecifiedTaxRegistration');
  const taxId = taxRegs.map((tr) => textOf(tr, 'ID')).find(Boolean) || textOf(partyNode, 'ID') || '';
  const regId = textOf(partyNode, 'SpecifiedLegalOrganization', 'ID') || '';
  const addr = child(partyNode, 'PostalTradeAddress');
  const street = textOf(addr, 'LineOne');
  const city = textOf(addr, 'CityName');
  const zip = textOf(addr, 'PostcodeCode');
  const country = textOf(addr, 'CountryID');
  const address = [street, city, zip, country].filter(Boolean).join(', ');
  const email = textOf(partyNode, 'URIUniversalCommunication', 'URIID') || '';
  return { name, taxId, regId, address, city, country, email };
}

function parseCii(root, fileName) {
  const doc = child(root, 'ExchangedDocument');
  const tx = child(root, 'SupplyChainTradeTransaction');
  const agreement = child(tx, 'ApplicableHeaderTradeAgreement');
  const settlement = child(tx, 'ApplicableHeaderTradeSettlement');
  const summary = child(settlement, 'SpecifiedTradeSettlementHeaderMonetarySummation');

  const docTypeCode = textOf(doc, 'TypeCode') || '380';
  const isCredit = docTypeCode === '381' || docTypeCode === '384';
  const id = textOf(doc, 'ID');
  const issueDate = formatDate(textOf(doc, 'IssueDateTime', 'DateTimeString'));
  const dueDate = formatDate(textOf(settlement, 'SpecifiedTradePaymentTerms', 'DueDateDateTime', 'DateTimeString'));
  const currency = textOf(settlement, 'InvoiceCurrencyCode') || 'EUR';
  const buyerRef = textOf(agreement, 'BuyerReference') || textOf(agreement, 'BuyerOrderReferencedDocument', 'IssuerAssignedID');
  const notes = children(doc, 'IncludedNote').map((n) => textOf(n, 'Content')).filter(Boolean);

  const supplier = parseCiiParty(child(agreement, 'SellerTradeParty'));
  const buyer = parseCiiParty(child(agreement, 'BuyerTradeParty'));
  const iban = textOf(settlement, 'SpecifiedTradeSettlementPaymentMeans', 'PayeePartyCreditorFinancialAccount', 'IBANID');

  const lineExt = numOf(summary, 'LineTotalAmount') ?? 0;
  const taxExcl = numOf(summary, 'TaxBasisTotalAmount') ?? lineExt;
  const taxAmount = numOf(summary, 'TaxTotalAmount') ?? 0;
  const taxIncl = numOf(summary, 'GrandTotalAmount') ?? round2(taxExcl + taxAmount);
  const prepaid = numOf(summary, 'TotalPrepaidAmount') ?? 0;
  const payable = numOf(summary, 'DuePayableAmount') ?? round2(taxIncl - prepaid);

  const taxBreakdown = children(settlement, 'ApplicableTradeTax').map((t) => ({
    taxableAmount: numOf(t, 'BasisAmount') ?? 0,
    taxAmount: numOf(t, 'CalculatedAmount') ?? 0,
    category: textOf(t, 'CategoryCode') || 'S',
    percent: numOf(t, 'RateApplicablePercent') ?? 0,
    exemptionReason: textOf(t, 'ExemptionReason') || '',
  }));

  const lines = children(tx, 'IncludedSupplyChainTradeLineItem').map((ln, idx) => {
    const lineDoc = child(ln, 'AssociatedDocumentLineDocument');
    const prod = child(ln, 'SpecifiedTradeProduct');
    const lineAgr = child(ln, 'SpecifiedLineTradeAgreement');
    const lineDel = child(ln, 'SpecifiedLineTradeDelivery');
    const lineSet = child(ln, 'SpecifiedLineTradeSettlement');

    const qtyNode = child(lineDel, 'BilledQuantity');
    const quantity = numOf(qtyNode) ?? 1;
    const unit = qtyNode?.attrs?.unitCode || 'EA';
    const unitPrice = numOf(lineAgr, 'NetPriceProductTradePrice', 'ChargeAmount') ?? 0;
    const lineNet = numOf(lineSet, 'SpecifiedTradeSettlementLineMonetarySummation', 'LineTotalAmount') ?? round2(quantity * unitPrice);
    const vatPercent = numOf(lineSet, 'ApplicableTradeTax', 'RateApplicablePercent') ?? 0;
    const vatCategory = textOf(lineSet, 'ApplicableTradeTax', 'CategoryCode') || 'S';
    const lineVat = round2((lineNet * vatPercent) / 100);

    return {
      lineId: textOf(lineDoc, 'LineID') || String(idx + 1),
      name: textOf(prod, 'Name') || `Line ${idx + 1}`,
      description: textOf(prod, 'Description'),
      quantity,
      unit,
      unitPrice,
      lineNet,
      vatPercent,
      vatCategory,
      lineVat,
      lineGross: round2(lineNet + lineVat),
    };
  });

  return {
    sourceFile: fileName,
    standard: 'CII / ZUGFeRD / Factur-X',
    docType: isCredit ? 'Credit Note' : 'Invoice',
    docTypeCode,
    isCredit,
    id,
    issueDate,
    dueDate,
    currency,
    buyerRef,
    iban,
    paymentId: textOf(settlement, 'PaymentReference'),
    notes,
    supplier,
    buyer,
    totals: {
      lineExtension: lineExt,
      netAdjustments: 0,
      taxExclusive: taxExcl,
      taxAmount,
      taxInclusive: taxIncl,
      prepaid,
      payable,
    },
    taxBreakdown,
    lines,
  };
}

/**
 * Parse a single XML string. Returns:
 * - { status: 'ok', invoice }
 * - { status: 'skipped', reason } (e.g. ANAF semnatura_*.xml digital signature)
 * - { status: 'error', reason }
 */
export function parseInvoiceXml(xmlString, fileName = 'invoice.xml') {
  const baseName = (fileName.split('/').pop() || fileName).toLowerCase();
  if (baseName.startsWith('semnatura_') || baseName.includes('signature')) {
    return { status: 'skipped', reason: 'Digital signature file (ANAF semnatura)' };
  }

  const root = parseXmlTree(xmlString);
  if (!root) {
    return { status: 'error', reason: 'Empty or malformed XML' };
  }

  if (root.local === 'Signature' || root.local === 'ApplicationResponse') {
    return { status: 'skipped', reason: `Non-invoice XML (<${root.local}>)` };
  }

  if (root.local === 'Invoice' || root.local === 'CreditNote') {
    const invoice = parseUbl(root, fileName);
    if (!invoice.id && !invoice.supplier.name && invoice.lines.length === 0) {
      return { status: 'error', reason: 'UBL file missing core invoice fields' };
    }
    return { status: 'ok', invoice };
  }

  if (root.local === 'CrossIndustryInvoice') {
    const invoice = parseCii(root, fileName);
    return { status: 'ok', invoice };
  }

  return { status: 'skipped', reason: `Unsupported XML root <${root.local}>` };
}

/**
 * Run accounting & integrity audit checks across a batch of parsed invoices.
 * Returns array of { severity: 'error' | 'warn' | 'info', code, invoiceId, supplier, file, message }.
 */
export function auditInvoices(invoices) {
  const warnings = [];
  const seen = new Map();

  for (const inv of invoices) {
    const key = `${(inv.supplier.taxId || inv.supplier.name || '').toUpperCase().trim()}::${(inv.id || '').trim()}`;
    if (inv.id) {
      if (seen.has(key)) {
        warnings.push({
          severity: 'error',
          code: 'DUPLICATE_INVOICE',
          invoiceId: inv.id,
          supplier: inv.supplier.name,
          file: inv.sourceFile,
          message: `Duplicate invoice #${inv.id} from ${inv.supplier.name || 'same supplier'} (also in ${seen.get(key)})`,
        });
      } else {
        seen.set(key, inv.sourceFile);
      }
    } else {
      warnings.push({
        severity: 'error',
        code: 'MISSING_ID',
        invoiceId: '(missing)',
        supplier: inv.supplier.name,
        file: inv.sourceFile,
        message: 'Invoice number (ID) is missing.',
      });
    }

    // Check line sums vs TaxExclusiveAmount (accounting for doc-level allowances/charges)
    if (inv.lines.length > 0) {
      const sumLines = round2(inv.lines.reduce((s, l) => s + l.lineNet, 0));
      const expectedNet = round2(sumLines + (inv.totals.netAdjustments || 0));
      const diffNet = Math.abs(expectedNet - inv.totals.taxExclusive);
      if (diffNet > 0.05) {
        warnings.push({
          severity: 'warn',
          code: 'LINE_SUM_MISMATCH',
          invoiceId: inv.id,
          supplier: inv.supplier.name,
          file: inv.sourceFile,
          message: `Lines sum (${expectedNet.toFixed(2)}) differs from header net (${inv.totals.taxExclusive.toFixed(2)}) by ${diffNet.toFixed(2)} ${inv.currency}.`,
        });
      }
    }

    // Check Net + VAT = Gross
    const calcGross = round2(inv.totals.taxExclusive + inv.totals.taxAmount);
    const diffGross = Math.abs(calcGross - inv.totals.taxInclusive);
    if (diffGross > 0.05) {
      warnings.push({
        severity: 'error',
        code: 'GROSS_TOTAL_MISMATCH',
        invoiceId: inv.id,
        supplier: inv.supplier.name,
        file: inv.sourceFile,
        message: `Net (${inv.totals.taxExclusive.toFixed(2)}) + VAT (${inv.totals.taxAmount.toFixed(2)}) != Gross (${inv.totals.taxInclusive.toFixed(2)}).`,
      });
    }

    // Missing Tax IDs
    if (!inv.supplier.taxId) {
      warnings.push({
        severity: 'warn',
        code: 'MISSING_SUPPLIER_TAX_ID',
        invoiceId: inv.id,
        supplier: inv.supplier.name,
        file: inv.sourceFile,
        message: 'Supplier Tax ID / CUI / VAT number is missing.',
      });
    }

    if (inv.isCredit) {
      warnings.push({
        severity: 'info',
        code: 'CREDIT_NOTE',
        invoiceId: inv.id,
        supplier: inv.supplier.name,
        file: inv.sourceFile,
        message: `Credit Note (type ${inv.docTypeCode}) — verify sign before posting to ledger.`,
      });
    }
  }

  return warnings;
}

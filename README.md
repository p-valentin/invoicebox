# InvoiceBox — Offline EU & RO e-Invoice (UBL / ZIP) to Excel & PDF

![InvoiceBox Cover](./assets/cover.svg)

**[Launch Live Web App (English)](https://p-valentin.github.io/invoicebox/)** · **[Deschide Aplicația (Română — RO e-Factura)](https://p-valentin.github.io/invoicebox/ro/)** · **[Get Pro (€14 One-Time + Offline HTML Bundle)](https://valivali.gumroad.com/l/invoicebox)**

**InvoiceBox** is a zero-backend, 100% browser-side batch converter for European and Romanian electronic invoices. Drop raw XML files or nested ZIP archives (including **ANAF SPV** downloads with `semnatura_*.xml`) and export clean **4-sheet Excel (`.xlsx`)** workbooks and printable **PDFs** — with **zero server uploads**.

> Disconnect your Wi-Fi after loading the page and verify: every parser, ZIP unpacker, `.xlsx` writer, and PDF generator runs locally in your browser with zero external runtime dependencies.

## Supported e-Invoice Standards

| Standard | Syntax | Countries / Use Case |
|---|---|---|
| **RO e-Factura (CIUS-RO)** | UBL 2.1 (`Invoice` & `CreditNote`) | Romania (ANAF SPV nested ZIPs, auto-skips `semnatura_*.xml`) |
| **Peppol BIS Billing 3.0** | UBL 2.1 (`Invoice` & `CreditNote`) | Belgium, Netherlands, Nordics, EU-wide B2B |
| **German XRechnung** | UBL 2.1 & UN/CEFACT CII | Germany mandatory B2B/B2G e-invoicing |
| **ZUGFeRD / Factur-X** | UN/CEFACT CII (`CrossIndustryInvoice`) | Germany, France |

## Key Features

- **Recursive Nested ZIP Support:** Drop a whole month's ANAF SPV archive (ZIPs inside ZIPs); digital signature XMLs (`semnatura_*.xml`) are skipped cleanly and counted.
- **4-Sheet Formatted Excel (`.xlsx`) Export:**
  1. `Summary` — one row per invoice, net/VAT/gross totals, IBAN, standard
  2. `Line Items` — full itemized breakdown linked by Invoice ID and Supplier
  3. `VAT Breakdown` — grouped by VAT category and rate (19%, 9%, 5%, 21%, 0%)
  4. `Audit Warnings` — every flagged accounting anomaly
- **Leading-Zero Protection:** Forces OOXML `inlineStr` text cells for CUI, VAT IDs, IBANs, and Invoice Numbers so Excel never truncates `RO00482915` or turns IDs into scientific notation.
- **Built-In Accounting Audit Checks:** Flags duplicate invoices (same Supplier Tax ID + Invoice Number), line-sum vs header-net mismatches, net + VAT vs gross mismatches, missing tax IDs, and credit notes (`381`/`384`).
- **Works on macOS, Linux, and Windows:** No Windows-only `.exe` installer required.

## Free vs. Pro (€14 One-Time)

- **Free (online):** Parse and inspect up to 5 invoices per batch, view/print individual PDFs, run audit checks, and export CSV. Includes a 1-click **Load 4 Sample Invoices** demo.
- **[Pro (€14 lifetime, no subscription)](https://valivali.gumroad.com/l/invoicebox):** Unlimited batch XML/ZIP processing, 4-sheet `.xlsx` export, Batch Multi-Invoice PDF Pack, plus a downloadable single-file `InvoiceBox-Pro-Offline.html` you can keep on your machine forever.

---

## Română — Convertor e-Factura XML / ZIP ANAF în Excel și PDF (100% Offline)

Deschide direct varianta în română: **[https://p-valentin.github.io/invoicebox/ro/](https://p-valentin.github.io/invoicebox/ro/)**

- Dezarhivează automat arhive `.zip` din ANAF SPV (inclusiv ZIP în ZIP) și ignoră `semnatura_*.xml`.
- Păstrează zerourile de început la **CUI / CIF**, **IBAN** și numărul facturii în Excel.
- Detectează automat **facturi duplicate**, facturi storno și greșeli de sumă / TVA.
- Procesare **100% locală în browser** — niciun fișier nu ajunge pe vreun server extern.

---

## Run Tests Locally

```bash
node tests/run-tests.mjs
```

*Disclaimer: Informational utility only — always verify exported figures against official XML files before filing with tax authorities.*

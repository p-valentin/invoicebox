# InvoiceBox

100% offline, client-side EU & RO e-Invoice batch converter (**RO e-Factura CIUS-RO**, **Peppol BIS 3.0**, **German XRechnung**, **ZUGFeRD / Factur-X CII**) → **4-sheet Excel `.xlsx`** + **clean printable PDFs**.

- **Zero server uploads:** Runs completely in your browser.
- **Recursive ZIP support:** Unpacks nested ANAF SPV ZIPs and skips `semnatura_*.xml` automatically.
- **Accounting audit checks:** Detects duplicate invoices, line-sum and net+VAT mismatches, and credit notes.
- **Leading-zero safe Excel:** Forces string cells for CUI, VAT IDs, IBANs, and Invoice IDs.

Live app: https://p-valentin.github.io/invoicebox/

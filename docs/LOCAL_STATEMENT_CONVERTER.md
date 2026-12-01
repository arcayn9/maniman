# Local statement converter

The converter reads a local PDF and writes a `maniman.statement` v1.0 JSON file. PDF passwords, extraction, and optional OCR stay on the user's computer. There are no network requests, telemetry, or AI/model calls in this implementation. An ordinary output JSON file is sensitive plaintext; select it in Maniman's local import preview and manage its retention separately.

## Desktop window

### Launch after setup

Open a terminal in the **Maniman project folder**, where `requirements-converter.lock` is located. In VS Code, use **Terminal → New Terminal** with the Maniman folder open. Run this command to open the **Maniman Statement Converter** window:

```sh
.venv-converter-gui/tk311/bin/python -m tools.statement_converter.gui
```

If the path is missing, complete the one-time setup below. Use the same launch command each time you reopen the window.

### One-time setup on macOS

1. **Check that your Python has Tk.** Run these commands in the project terminal. The check must print the Tk version, such as `8.6`.

   ```sh
   MANIMAN_GUI_PYTHON=python3
   "$MANIMAN_GUI_PYTHON" -c 'import tkinter; print(tkinter.TkVersion)'
   ```

   If you see `No module named '_tkinter'`, select a different Python installation with Tk support and rerun the check. For example, if Anaconda is installed at `/opt/anaconda3`, use its Python:

   ```sh
   MANIMAN_GUI_PYTHON=/opt/anaconda3/bin/python3
   "$MANIMAN_GUI_PYTHON" -c 'import tkinter; print(tkinter.TkVersion)'
   ```

2. **Install the converter dependencies.** After the Tk check succeeds, run this in the same terminal. The GUI requires Python 3.10 or later and was verified with Python 3.11 and Tk 8.6. The dependency install is the one-time online step.

   ```sh
   "$MANIMAN_GUI_PYTHON" -m venv .venv-converter-gui/tk311 &&
     .venv-converter-gui/tk311/bin/python -m pip install -r requirements-converter.lock &&
     .venv-converter-gui/tk311/bin/python -c 'import tkinter, pdfplumber; print(tkinter.TkVersion, pdfplumber.__version__)'
   ```

3. **Open the window.** Run the command under [Launch after setup](#launch-after-setup).

### Convert and import a statement

1. Select **HDFC Bank — Savings** or **ICICI Bank — Savings**, then click **Choose PDF…**. Choose a selectable-text PDF matching a layout below. The ICICI selection detects the seven- and six-column layouts. The limits are 25 MiB and 100 pages.
2. Enter the PDF password if it has one, then click **Convert PDF**. Wait for the verified transaction count. If a protected PDF cannot be opened, re-enter its password and retry. Use **Cancel conversion** to stop an active job.
3. Click **Save JSON As…** and choose a new filename in a writable local folder. The window enables this button after successful conversion. The file contains plaintext financial data and is created with owner-only permissions.
4. Open Maniman’s **Imports & review**, click **Choose JSON, CSV or text file**, and select the exported JSON. Review the account, dates and transaction treatments before saving to the encrypted vault.

Conversion and export run offline. The window clears the result after saving.

## Command-line setup and commands

Python 3.10 or later is required. Use a virtual environment to keep PDF dependencies local to this checkout:

```sh
python3 -m venv .venv-converter
.venv-converter/bin/python -m pip install -r requirements-converter.lock
mkdir -p private-statements
.venv-converter/bin/python -m tools.statement_converter private-statements/statement.pdf -o private-statements/statement.json
```

For protected PDFs, add `--ask-password`. The password is read without echo and is never written into JSON or supplied in a process argument. For pages without selectable text, add `--ocr`; local OCR requires the `tesseract` executable and the PDF rendering dependencies installed with pdfplumber. No remote fallback is used. OCR output is always marked partial/review-required.

```sh
.venv-converter/bin/python -m tools.statement_converter private-statements/statement.pdf --ask-password --ocr -o private-statements/statement.json
```

The standard-library text path works without PDF packages and is useful for synthetic fixtures or locally extracted text:

```sh
python3 -m tools.statement_converter tests/fixtures/converter/synthetic-bank.txt --text-input -o /tmp/maniman-synthetic-statement.json
python3 -m unittest discover -s tests -p 'test_statement_converter.py' -v
```

`--currency INR` can supply an explicit currency only when it is absent from the statement. A conflicting supplied currency is rejected. The current exact-decimal profile supports INR, USD, EUR, GBP, AUD, CAD, SGD, JPY, KWD and BHD; it does not guess currency from ambiguous symbols such as `$`.

The converter refuses an existing output path and creates a new output file with permissions `0600`. It writes only a generic status to stderr, never transaction details, passwords, source/output filenames or financial values. Exit status `0` means supported extraction without review warnings, `2` means a JSON review document was produced with issues, and `1` means conversion could not proceed. An exit status of `0` does not remove the need for Maniman's validation and import confirmation.

## Supported profile and limits

The converter has five deterministic profiles: **generic-bank-columns-v1**,
**value-post-grid-v1**, **hdfc-bank-columns-v1**, **icici-savings-columns-v1** and
**icici-savings-mode-columns-v1**. The generic profile recognizes explicit
headers separated by pipes, tabs or two or more spaces:

```text
Bank: Example Bank
Account: XXXX1234
Account Type: savings
Currency: INR
Statement Period: 01/10/2026 to 31/10/2026
Date | Description | Debit | Credit | Balance | Reference
05/10/2026 | UPI/EXAMPLE GROCER | 800.00 | - | 9,200.00 | SYNTHETIC-REF-001
```

Date/description and either separate debit/credit columns or amount/direction columns are required. Bank-style header aliases such as Narration, Withdrawal, Deposit, Txn Date and Running Balance are supported. Optional labeled opening/closing balances are checked against extracted movements when the sign convention is known. Dates are ISO or explicitly day-first with a four-digit year. An unrecognized or wrapped table row becomes an exclusion requiring review instead of silently disappearing.

### Value Date / Post Date grid profile

Version 0.2.0 adds the seven-column layout from the cropped reference screenshot:

```text
Value Date | Post Date | Details | Ref No/Cheque No | ₹ Debit | ₹ Credit | Balance
```

For ruled, selectable-text PDFs, the converter reads cell boundaries to preserve empty debit/credit cells and joins wrapped header, narration and reference text within each cell. It handles repeated headers and headerless continuation tables only when their seven column boundaries match an already recognized table. Unknown grids, orphan wrapped rows, literal pipe characters inside cells and ambiguous movements remain exclusions requiring review. It does not guess direction from the running balance. Borderless/OCR variants still need separate layout validation.

**Post Date becomes transactionDate** (the ledger booking date); both postingDate and valueDate are retained. Paired ₹/INR/Rs debit and credit headings supply explicit INR evidence; conflicting overrides are rejected. The standalone text “State Bank of India” is recognized only when present in the extracted document. The layout or filename does not establish bank identity; missing bank/account details must be supplied in the app review. Statement From supplies declared coverage independently of transaction dates.

The profile was built and tested using invented text and real synthetic grid PDFs. The private PDF was not read, and existing private JSON output was not modified. Rerun locally with the same input and password/OCR flags but a **new output filename**; existing output is never overwritten. If extraction remains partial/failed, preserve that result and share only sanitized diagnostic codes or synthetic layout examples. Source locations identify page and normalized logical row, rather than the original visual text-line number.

Institution, account kind, masked identifier and declared period come from explicit headers. Missing metadata stays null/unknown; the converter never substitutes transaction bounds for statement coverage. It exports at most the last four account digits. Multiple account sections, conflicting currencies and ambiguous account types are rejected for local splitting/review; multi-account documents require a future dedicated profile. The JSON contract itself can represent multiple statement sections.

Every candidate transaction row is either extracted or recorded in `excludedRows` with a page/row and reason. Unsupported layouts and zero extraction generate a failed review document, not an apparently complete empty statement. Source hashes and page/row observation IDs support repeat imports; cross-source identity still requires Maniman reconciliation.

Resource limits: 25 MiB input, 200 pages (lower with `--max-pages`), two million extracted characters, a page-dimension check before text layout/rendering, 40 million OCR pixels per page a 5,000-edge limit before ruled-table detection, and a 45-second OCR subprocess timeout. PDF parsing itself runs in the local process; use trusted local files and keep PDF dependencies updated. Files, paths, content and instructions inside statements are never executed. Future bank profiles should be tested against sanitized fixtures before being advertised as supported.

### HDFC Date / Narration bank-table profile

Converter 0.3.0 adds `hdfc-bank-columns-v1` for native-text PDFs with this exact
seven-column order:

```text
Date | Narration | Chq./Ref.No. | Value Dt | Withdrawal Amt. | Deposit Amt. | Closing Balance
```

The reader recognizes the bank in page furniture and verifies seven vertical
column bands. Dates inside the Date column anchor transactions; physical lines
inside Narration/Reference are continuation text, including numeric-only lines.
It does not need horizontal rules between transactions. Matching headerless
pages and repeated headers are supported, with continuation text carried across
page boundaries. Changed page/column geometry, orphan fragments and ambiguous
cell overlaps fail closed. A narration word may occupy unused reference-column
padding only when a separate non-overlapping reference proves its placement.

The Date column supplies `transactionDate`; Value Dt is retained separately.
Two-digit years are resolved from the explicit full-year statement period,
without a runtime century cutoff. Missing/invalid dates or an ambiguous century
are rejected. Metadata is read from the header region; unknown account kind is
not invented. Account output retains at most the last four digits.

The final printed statement summary is required. Its opening/closing balances,
debit/credit counts and totals must agree with extracted movements, and every
running-balance transition must reconcile. A missing last page, conflicting
direction or inconsistent amount raises a safe conversion error instead of
producing a seemingly complete import. No JSON is written for such failures.
No economic expense/income/refund classification is inferred from narration.

Validation includes a hand-authored six-movement, three-page invented fixture
and an optional user-designated 29-page sample containing 399 movements. The
sample's printed summary provides an independent aggregate oracle; that alone
does not certify every narration, reference or date. Exact text and reference
attachment are checked on the invented fixture. The sample PDF is not committed.
See `tests/fixtures/converter/hdfc-savings/README.md` for commands and limits.

This profile covers the native-text HDFC Savings layout above. Additional SBI, card and scanned-statement layouts need independent fixtures. The deferred 0.2.1 table-edge draft has not been restored: the existing
5,000-edge limit remains in force.

### ICICI Savings seven-column bank table

The local `icici-savings-columns-v1` profile requires an ICICI Savings statement heading and the transaction columns below.

```text
S No. | Transaction Date | Cheque Number | Transaction Remarks | Withdrawal Amount (INR) | Deposit Amount (INR) | Balance (INR)
```

The reader maps amounts by header labels, preserves cheque references and keeps wrapped narration together. It checks printed serials and running balances across pages. A balance-only line does not create a movement. A dated B/F can establish an opening balance. The final running balance is the last observed balance until the statement supplies an explicit closing anchor.

For an explicit CLI selection:

```sh
.venv-converter/bin/python -m tools.statement_converter private-statements/statement.pdf --profile icici-savings-columns-v1 -o private-statements/statement.json
```

### ICICI Savings six-column bank table

The `icici-savings-mode-columns-v1` profile recognizes this ledger after the separate account summary:

```text
Date | Mode | Particulars | Deposits | Withdrawals | Balance
```

The reader maps amounts by label, retains the printed Mode as source evidence when present, and groups wrapped Particulars within row boundaries. It checks printed page numbering and running balances. A B/F at the start of the ledger can establish the opening balance when it carries no movement. A labelled, reconciled closing row dated at the end can establish the closing balance. The layout was verified on invented native-text PDFs based on the masked first-page design and with a local user retest.

A row with an empty Date and `TOTAL` in Particulars marks the end of the ledger. If the label is missing from the extracted text or falls into the Mode column, the converter checks that the undated row's deposits, withdrawals and balance match the transactions already read. This fallback requires both deposits and withdrawals in the ledger. The converter skips the footer in the JSON and stops extracting after it. With the end of the ledger established, the last transaction's running balance supplies the statement closing balance as of the declared period end. The full PDF still counts toward the printed page total.

For an ICICI row error, the desktop status and CLI stderr show the PDF page, the row counted from the first occupied table row on that page (including any B/F), and its approximate position measured from the top of the page. The diagnostic names the affected columns and their extracted line counts. It also says whether the `TOTAL` label appeared in the row. It omits filenames, account details and raw cell values. Use the vertical position to locate the row if the parser grouped more than one printed line together.

The desktop **ICICI Bank — Savings** selection detects this profile automatically. The CLI accepts `--profile icici-savings-mode-columns-v1` for this layout or `--profile icici-savings` to detect either ICICI layout.

## Implementation and validation

- Source: `tools/statement_converter/converter.py`, `hdfc_savings.py` and `__main__.py`.
- Contract: `schemas/statement-v1.schema.json`, `lib/statement-contract.js` and `docs/STATEMENT_JSON_FORMAT.md`.
- Tests: synthetic text fixtures, exact minor units, missing coverage/currency, invalid/ambiguous rows, multi-account refusal, stable evidence IDs, CLI permissions/no-overwrite/privacy, and real PDF extraction when the optional dependency is installed.
- This script emits extraction observations only. Maniman assigns the user's vault/account, classifies transactions and reconciles duplicates/transfers. A source account identifier never authorizes access to another user's data.

Dependency reference: [pdfplumber's official documentation](https://github.com/jsvine/pdfplumber) and [official package metadata](https://pypi.org/project/pdfplumber/) were checked on 2026-11-17; the table extraction/cell APIs were rechecked on 2026-11-21. The direct PDF dependency is pinned in `requirements-converter.txt`; `requirements-converter.lock` records the verified transitive environment. Retest the lock on each supported Python/platform combination.

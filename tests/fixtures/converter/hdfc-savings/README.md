# HDFC Savings extraction acceptance fixtures

Tracking: [MAN-16](https://arcayn9-dev.youtrack.cloud/issue/MAN-16).
These independent expectations exercise the bounded `hdfc-bank-columns-v1`
native-text adapter. They are not a claim of universal HDFC support.

## Independent expected results

- `layout.json` contains invented page content and drawing positions. The test
  renderer imports no production parser and reads no external financial files.
- `expected.json` is a separately hand-authored six-movement ledger. It is never
  regenerated from converter output. Its independent totals are opening
  10,000.00, withdrawals 1,789.99, deposits 200.00 and closing 8,410.01 INR.
- `sample-summary.json` records counts and monetary totals read independently
  from the user-designated sample's printed final summary: 399 movements,
  335 debits and 64 credits. The fingerprint binds this aggregate oracle to
  that particular PDF. The source PDF, extracted rows and identifiers are not
  copied into the repository.

The invented PDF has three pages, only first-page headings, vertical rules but
no horizontal transaction separators, repeated non-table content, two-digit
day-first dates, separate booking/value dates and blank opposite-side amounts.
Its narratives include account/reference numbers, two numeric-only cross-page
continuations, a quantity-like number and two genuinely identical purchases
with different references. The final-page summary is outside the table.
`narrationPages` documents where source text belongs; current statement JSON
only requires the transaction's anchor page. No new provenance schema is implied.

The oracle describes account movements, not their economic classification.
Words such as REFUND or TRANSFER in narration do not establish reporting policy.

## Run the tests

```sh
.venv-converter/bin/python -m unittest discover -s tests -p 'test_hdfc_savings_converter.py' -v
```

All fixture, extraction and rejection checks are blocking tests. The original
expected-failure markers were removed when the adapter satisfied both positive
oracles. Do not regenerate expected results from the implementation.

To include the optional full sample, set `MANIMAN_HDFC_SAMPLE_PDF` to its local
path before running the command. There is no hardcoded personal path or
automatic scan of statement folders. A different file is rejected before tests
run; it needs an independently reviewed oracle. No network service is used.

The full-sample check verifies counts, totals and each running-balance transition.
It also compares complete narration/reference token streams against the source
columns using counts and non-disclosing digests. That proves conservation of the
source-column text, not every attachment or date. The small fixture supplies
exact per-transaction field and narration expectations. Neither claims support
for every layout or economic treatment.
Negative checks cover shifted columns, truncated documents, orphan/monetary
continuations, invalid/ambiguous dates, account conflicts, overlapping cells,
conflicting directions, changed balances/summary and safe error messages.
`tests/statement-pipeline.test.js` also exercises the invented PDF through the
CLI, reviewed import, encrypted persistence, reload and undo. These checks do
not complete migration or physical-device verification.

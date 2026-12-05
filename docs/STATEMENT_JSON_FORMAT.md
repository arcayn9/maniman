# Statement JSON format 1.0

The local converter and Maniman share [`schemas/statement-v1.schema.json`](../schemas/statement-v1.schema.json). The dependency-free [`lib/statement-contract.js`](../lib/statement-contract.js) adds semantic checks used by the browser and tests. This format imports observations; it does not replace a vault or restore a whole-app backup.

See the fully synthetic [example](examples/statement-import.example.json). Its missing document fingerprint intentionally produces a review warning. A real converter should supply a content fingerprint such as `sha256:<hex>`; no document password or full account/card number belongs in this file.

## Envelope and identity

- `format` must be `maniman.statement`; `schemaVersion` must be the string `1.0`. Other versions are rejected until an explicit migration exists.
- `source` records the original document ID/fingerprint, converter/profile versions, extraction method and source page count. Supported extraction methods are `pdf_text`, `local_ocr`, `ocr`, `mixed`, `text_input`, `manual`, `structured_data` and `unknown`.
- `institution` contains evidenced name/code/country, status and optional page/text evidence. Missing names/codes remain null and require review, rather than being inferred from an account filename or currency.
- `statements` contains one or more account sections. Each `statementId` is unique within the document. All transaction `observationId` values are also document-unique. These are source-local identities, not proof that transactions in different documents are equal.
- `issues` records structured `{code, message, severity?, path?}` diagnostics. `severity` is `info`, `warning` or `error`. Message content is untrusted text and must be rendered as text, never executed or interpreted as markup.

Institution and period statuses are `extracted`, `unknown` or `user_confirmed`. Converter confidence or a `user_confirmed` string supplied by a file does not bypass Maniman's own validation and preview.

## Account section

`sourceKind` is `bank_statement`, `card_statement`, `wallet_statement`, `payment_app_statement`, `other` or `unknown`. Account metadata contains:

| Field | Meaning |
| --- | --- |
| `kind` | Nonempty descriptive kind, e.g. `savings`, `current`, `checking`, `credit_card`, `wallet`, `cash`, or null/`unknown` when unrecognized |
| `maskedIdentifier` | Masked statement account/card identifier or null; last-four digits alone are not sufficient to resolve an account |
| `currency` | Uppercase supported ISO currency code, or null when extraction could not establish it |
| `period` | Declared start/end dates, status and source evidence; missing boundaries require review |
| `observedTransactionRange` | Optional earliest/latest extracted transaction dates, validated against observations; never used to certify full-period coverage |

The importer matches only against the active user's vault. Imported account/owner IDs cannot grant access or choose another user's records. When matching is ambiguous, the app requests account selection or creation. The converter never needs a vault key or a Maniman account ID.

## Transaction observations and money

Each observation requires `observationId`, `transactionDate`, `description`, `direction`, `amountMinor`, `currency`, `references`, `sourceLocation` and `issues`. Optional fields include `sourceTransactionId`, `postingDate`, `valueDate`, `runningBalanceMinor` and extraction `hints`.

Dates are real Gregorian calendar dates formatted `YYYY-MM-DD`; invalid dates are rejected, never replaced with today. Unknown posting/value dates use null. `direction` is `debit` or `credit` relative to the statement account, not a final expense/income classification. Card settlements, refunds, transfers and investment movements still need reconciliation and economic treatment.

`amountMinor` is a positive safe integer. For INR, ₹800.00 is `80000`; JPY uses zero decimal places and KWD uses three. Currency exponents come from `Intl.NumberFormat`; supported currencies are checked against `Intl.supportedValuesOf('currency')` where available, with a conservative fallback on older runtimes. The app must not assume every currency has two decimals or combine currencies without a conversion policy. Each posting's currency matches its statement account; original foreign purchase details should be preserved separately rather than changing ledger units.

References are arrays of `{type, value}` with string values, preserving leading zeros. `hints` may contain nullable `paymentRail`, `transactionApp` and `counterparty` suggestions. The optional `sourceMode` preserves the value of a dedicated statement Mode column as source evidence. `sourceLocation` contains a positive page number and an optional positive row number, bounded by the source document's page count. Evidence objects may additionally contain text.

For the native HDFC bank-table profile (`hdfc-bank-columns-v1`), Maniman derives narration details during app review. Supported details include an explicit payment rail, reference, counterparty, UPI ID, IFSC and masked bank account or card endings. Positional rules require the expected token format and surrounding fields. Conflicting or unsupported details stay blank.

For six-column ICICI Savings (`icici-savings-mode-columns-v1`), the same review displays explicit UPI, IMPS and ACH markers, proposed names and UPI IDs from supported slash-delimited rows, proposed references following `MMT/IMPS` or `BIL/INFT`, and labelled masked bank account endings. Variable trailing narration stays available in the original text.

The encrypted vault stores these details beside the original observation, with the field, displayed value, rule version, status and start/end offsets into the original narration. Offsets use JavaScript string indices and recover the matching substring. Bank account and card endings store only the masked display value in the added details. Confirming a detail changes its status to `user_confirmed`. Original statement identity, source metadata and financial fields stay intact. The statement JSON format stays at version 1.0.

## Row accounting and incomplete extraction

Each section has `extraction` with `status` (`complete`, `partial` or `failed`), `transactionRowCount`, `excludedRows` and `issues`.

`transactionRowCount = transactions.length + excludedRows.length`

The count concerns candidate transaction rows, not headers, footers or blank lines. An excluded row requires a human-readable `reason`; retain a `sourceLocation` when available. A section with excluded candidate transactions cannot declare itself complete. Missing extraction metadata, malformed rows and inconsistent counts are validation errors.

A failed extraction can still be a structurally valid review envelope with no transactions, unknown account currency and explicit exclusions. Maniman must not commit such a document merely because schema validation succeeds. Incomplete extraction, source error-severity issues and unknown account/coverage details require resolution under the app's review policy.

## Balance conventions

Opening and closing balances, when supplied, contain a date, signed integer `amountMinor` and `position` (`start` or `end`). `signConvention` is:

| Convention | Movement arithmetic |
| --- | --- |
| `positive_asset_balance` | Credit adds; debit subtracts |
| `signed_balance` | Credit adds; debit subtracts; liability may already be represented as negative |
| `positive_liability_balance` | Debit adds to amount owed; credit reduces it |
| `unknown` | No automatic arithmetic certification |

Opening plus movements must equal closing when the extraction is complete, no rows were excluded, the balance dates align with known statement boundaries, and the sign convention is known. The effective date of a bank transaction must fall within its statement period. For card statements, a purchase date may precede the billing cycle when the statement provides no posting date. A posting date must fall within the cycle for verification. A mismatch is an error and incomplete evidence produces a review warning. Arithmetic uses integer `BigInt` accumulation to avoid intermediate floating-point overflow.

Credit-card sections may include a `cardBill` object with `totalDueMinor`, `minimumDueMinor` and `dueDate`. These fields come from the printed bill. Omit unavailable values or use `null`. The amounts use the account currency’s minor units. A minimum due is nonnegative. The due date uses YYYY-MM-DD. A printed total can be available even when the opening, movement and closing amounts do not reconcile. A credit balance checkpoint requires reconciled amounts and confirmation that the bill covers the full credit account.

The HDFC credit card reader can also provide `cardBill.creditLimitMinor` and `cardBill.availableCreditMinor` from the respective printed labels. These use the section’s currency and statement period end as the reporting date. The total limit is nonnegative and available credit is signed. Omit fields that are missing or ambiguous. The user confirms whether the reported figures cover the full credit account during review.

The selectable-text HDFC credit card profile can include `balances.rounding: "nearest_rupee"` on a positive-liability INR statement. The reader requires the two printed amounts due to agree and verifies extracted credits and debits against their respective printed totals. The exact closing liability must reconcile to the paise, and its unique nearest whole rupee must equal the printed `cardBill.totalDueMinor`. Half-rupee ties require review. `balances.closing.amountMinor` contains the exact closing liability used for an approved checkpoint.

## Validation API and limits

Load the library as a normal browser script (`globalThis.ManimanStatement`) or `require('../lib/statement-contract.js')` in Node. It exports:

```js
isStatementDocument(value); // format discriminator, not a full validator
validateStatementDocument(value); // {valid, errors: [{path, code, message}], warnings: [...]}
currencyExponent('INR'); // 2; throws RangeError for unsupported/invalid codes
```

Validation does not mutate the document and does not use network services, a generative model or executable content from the file. Structural validity is separate from permission to commit: the importer must apply its review, ownership, currency and encrypted-storage requirements. Diagnostics can contain source-provided text; escape it in UI output.

The envelope is limited to 1,000 sections, 10,000 source pages and 100,000 total transaction observations. Strings and diagnostic lists have additional bounds. The file-selection/import layer must enforce its own byte limits before parsing; schema validation is not a substitute for input resource limits. Unknown root fields are rejected to avoid confusing statement documents with application backups. Nested extensions must not bypass known-field validation.

Tests: `node --test tests/statement-contract.test.js`.

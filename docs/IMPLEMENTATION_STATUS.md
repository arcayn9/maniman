# Implementation milestones

Started: 2026-11-17. Scope: implement the agreed generic, continuous tracker through reviewable increments. The detailed architecture remains in [the implementation plan](EXPENSE_ANALYSIS_IMPLEMENTATION_PLAN.md).

## Current increment: implemented for synthetic validation

| Workstream | Owner | Deliverable | Status |
| --- | --- | --- | --- |
| Contract | statement_contract worker | Versioned JSON Schema, browser/Node semantic validator, fixtures and tests | Implemented; automated checks pass |
| Local conversion | local_converter worker | Local PDF/text-to-JSON CLI, local OCR/password handling, explicit unsupported-layout handling and tests | Implemented for generic explicit-column profile; real bank layouts need separate fixtures |
| Import workflow | statement_import worker | Bank/account/period preview, explicit account mapping/creation, idempotent import, evidence and safe batch undo | Implemented; automated checks pass |
| Privacy and integration | primary worker + reviews | Encrypted IndexedDB vault and backups, recovery verification, owner/session guards, restricted server/cache behavior and integration checks | Implemented; browser/live-cloud gates remain open |

Statement commit/undo and subsequent ordinary app saves use encrypted persistence. No plaintext fallback is written. Initial parser support is determined by tested format profiles; unknown documents remain review documents rather than silently creating a complete ledger. Existing user data files were preserved; no live database migration or deployment was performed.

## Verification completed on 2026-11-17

| Check | Result |
| --- | --- |
| `node --test tests/*.test.js` | **58 passed**, including real localhost HTTP tests, owner-switch sync regressions, currency guards, contract/import, end-to-end converter → encrypted save → reload → undo, and recovery-form event tests |
| `.venv-converter/bin/python -m unittest discover -s tests -p 'test_*.py' -v` | **20 passed**, including actual synthetic text PDFs, password-protected PDF rejection/unlock, local OCR, exact decimal extraction, row accounting and pre-render resource limits |
| JavaScript syntax and `git diff --check` | Passed |
| Native browser visual/interaction check | Initial check was blocked by permissions; desktop and 375px synthetic rendering were inspected on 2026-11-21. Physical-device, vault visual and live-data release checks remain pending. |
| Live Supabase RLS/auth and phone/laptop interoperability | **Pending:** implementation uses mocked sync/owner tests; no live financial data or account changes were used |

The isolated `.venv-converter` is installed for local PDF tests. `requirements-converter.lock` records its versions; The app and Node test/server code have no runtime package dependencies; `package-lock.json` also pins the Wrangler development tooling for cloud builds. The Supabase browser SDK is pinned and bundled locally with its license and checksum.

## Finance Workspace UI — 2026-11-21

The user selected option 1, Finance Workspace (UI/UX Pro Max). The live app now has grouped blue navigation, summary-first overview, a responsive ledger, dedicated Imports & review screen and branded accessible vault dialogs. [DESIGN.md](../DESIGN.md) records the accepted system. Coverage shows confirmed statement periods only; baseline, priorities and card-influence remain roadmap features.

Current Node suite: **78/78 passed**. UI regression coverage adds imports routing/persistence, upload options and owner guards, confirmed coverage, ledger escaping and combined filtering. The isolated visual preview uses synthetic data and disables saving. Desktop and 375px rendering were inspected; physical-device, vault visual, live-cloud and financial-data validation remain release gates.

## Current limits and release gates

1. Converter support is the tested generic explicit-column layout and the ruled Value Date/Post Date grid profile, not universal HDFC/ICICI/SBI coverage. Multi-account PDFs need local splitting until a dedicated profile exists. OCR output is deliberately partial and must be corrected locally before app commitment; an interactive review tool/skill wrapper is follow-up work.
2. Reporting remains one currency per vault, with legacy major-unit arithmetic; currency relabeling after financial data exists is blocked. Full minor-unit domain/report migration remains future work.
3. Reconciliation currently supports source-identity reimports, explicit linking and user-selected transfers/treatment. Automatic reference/fuzzy reconciliation, refund economic types and richer classification rules remain M3–M4.
4. Encrypted backups, separate owner namespaces, conflict preservation and revision-checked writes are implemented. Full multi-device enrollment/merge UI and hosted operational validation remain M1; browser QA must complete before claiming a verified release.
5. User-defined priority rules, recurring-pattern detection, monthly baseline and card-influence dashboards remain M4–M6. The first personal three-month assessment should validate these later capabilities once implemented.

## Subsequent increments

1. Complete encrypted multi-device enrollment/sync and migration coverage, owner isolation and configurable account relationships (M1).
2. Extend reference-based cross-source reconciliation, transfers/refunds and continuous import evidence (M3).
3. Add user-defined purposes/priorities, reusable combination rules, exceptions and provenance (M4).
4. Add confirmed recurrence, monthly baseline, user-reviewed card influence and reproducible dashboards (M5–M6).
5. Broaden local conversion profiles and optional local-model/skill support; benchmark multi-year history and prepare independent-user launch checks (M7).

## Verification gates

- Converter output passes both the shared contract and app-side validation; every candidate row is accounted for.
- Missing bank/account/period and ambiguous identifiers never become invented values or silent account choices.
- Reimports and batch undo preserve evidence and do not collapse legitimate identical purchases.
- Local snapshots/backups are encrypted; wrong credentials and tampered ciphertext fail closed; no sensitive API response is cached.
- Existing manual/text/CSV workflows remain usable. Real source documents, JSON exports and credentials stay out of fixtures/source control.

## Run the current increment

```sh
npm start
```

Open `http://127.0.0.1:4173`, create/unlock the vault and complete recovery-key verification. Follow the [local converter guide](LOCAL_STATEMENT_CONVERTER.md) for the separate PDF step, then select statement JSON through Imports & review. The app runs only while its local server is running. The separate synthetic UI preview, when running, is on port 4174 and does not save changes.

## UI refinement — 2026-11-21

Typography now uses responsive card sizing and smaller, unbroken monetary values; mobile amounts occupy their own line. Exceptional value lengths use contained scrolling instead of ellipses or page overflow. The secondary mobile control is a labeled three-line menu. The shared logo is an M-shaped wallet outline with a clasp, used in the sidebar, mobile header, vault and installed-app icon.

Verification: 16 relevant workspace/vault/cache tests passed, JavaScript syntax and whitespace checks passed, SVG parsed successfully, and the preview serves the updated stylesheet. A fresh native screenshot check returned a blank blue image, so visual verification of this refinement remains pending user review.

Currency/action refinement: new vault and starter defaults are INR with ₹/Indian grouping. Existing currencies retain their denomination. Common action buttons use accessible local SVG icons with their original bindings; default-currency preservation and contextual icon labels have regression coverage. Full Node suite: 73 passed.

## User’s Guide and feature branch

Added 29 searchable, category-filtered walkthroughs under User’s Guide in desktop navigation and the mobile App menu. Instructions cover every implemented app view, local conversion, statement review/linking/undo, manual/direct imports, account checkpoints, reports, budget/goal/bill behavior, tags, vault recovery/backups, reset actions and optional cloud limitations. The same catalog generates `docs/USER_GUIDE.md`; tests enforce matching content. The guide is part of the allowlisted public/offline app shell, with no financial data or remote search calls.

Validation: 78 Node tests and 20 Python converter tests passed. Guide search, empty states, contextual navigation, restored route acceptance and public asset serving have dedicated coverage. Feature branch: `codex/finance-workspace-user-guide`. No merge or cloud deployment is part of this push; the requested deployment follows a confirmed merge to main and validation of the existing hosted configuration.

## Cloudflare build fix — 2026-11-21

The Cloudflare pipeline ran `wrangler versions upload` without an entry point or assets configuration. Added an assets-only `wrangler.jsonc`, a public-allowlist static build into ignored `dist`, safe environment-based browser config generation, and pinned Wrangler 4.166.0. The Wrangler build hook supports the logged existing command; documented build/production/version-preview commands are in `CLOUDFLARE_DEPLOYMENT.md`.

Validation: 84 Node tests passed, including packaging exclusions, generated configuration, privileged-key rejection, output cleanup and symlink guards. Wrangler version-upload dry-run passed. Local Cloudflare runtime served all 12 public app files with correct config/cache headers, rejected 11 non-public paths with 404 and did not provide a writable state API. No production activation, database migration or private-vault changes were performed.

## Account/vault repair — implemented, release checks pending

Branch: `codex/account-vault-recovery`. Section 12 of the implementation plan records the fixes and acceptance criteria. Account sign-in/sign-up now precedes vault selection, with an explicit local-only choice and Change account/Retry actions. Signup validates account passwords, supplies the app confirmation redirect and supports confirmation resend without claiming email delivery. Stale refresh-token recovery clears only the account session.

Active-tab reload can resume through a bounded nonextractable CryptoKey held in service-worker RAM. Only a random per-tab capability is stored in sessionStorage; passphrases, recovery keys and encryption keys are not persisted for resume. Lock/logout/account change/inactivity revoke access; worker loss or browser suspension can require unlocking again. Encrypted browser storage remains a working replica, with independent backups still necessary.

Phone/laptop account access reuses the same cloud envelope and passphrase/recovery key. Clean replicas can receive newer cloud snapshots; dirty/conflicting copies are preserved. Fresh-device cloud read failure cannot create a competing empty vault. Explicit local-only adoption retains the original; legacy-cloud migration can reuse its key atomically without merging the local and cloud datasets. Divergent older cloud records are preserved as encrypted conflict copies. New/migrated vaults sync immediately.

Read-only hosted checks verified `app_states` RLS and owner SELECT/INSERT/UPDATE policies. Provider logs showed rejected credentials, an invalid refresh token and signup without a valid password. No SMTP error was established. No live user records, auth settings, schema, real statements or exported vault files were changed.

Verification: **107 Node tests** and **20 Python converter tests** pass. Regression coverage includes account-first ordering, signup/resend, owner races, stale tokens, RAM reload/expiry/revocation, two-device same-secret encryption, clean refresh, dirty conflicts and legacy/local migration. Static build and Wrangler version-upload dry-run pass. The local Cloudflare runtime served all 15 public assets, blocked 9 private/API paths and rejected state writes. Native browser verification was interrupted by active browser use; visual reload behavior, live email delivery and physical phone/laptop checks remain pending. No production activation was performed.


## Value/Post Date statement layout — 2026-11-21

Converter 0.2.0 adds `value-post-grid-v1` from the user-provided cropped column reference. It recognizes Value Date, Post Date, Details, wrapped Ref No/Cheque No, explicit rupee debit/credit labels and Balance. Ruled-PDF cell extraction retains empty direction columns and in-cell wrapped text. Post Date supplies the ledger date while both source dates remain available. Matching headerless continuations are supported; ambiguous/orphan content stays review-required. Bank identity is extracted only from explicit document text.

Synthetic tests cover actual grid PDFs, repeated headers, headerless/changed-column continuations, multiline narration, blank debit/credit cells, currency conflict and invalid rows. The new profile also passes converter → app reviewed import → encrypted persistence → reload → undo validation. The user's private PDF was not read, existing private JSON was not modified, and private files/screenshots were not copied into fixtures; actual bank-file validation is a user-run local step. This local-tool change requires no hosted-app deployment.

Validation for this increment: 108 Node tests and 28 Python converter tests pass, including actual synthetic grid PDFs and negative extraction cases. The app pipeline validates the new profile through import, encrypted persistence, reload and undo.


## Deferred drafts — 2026-11-22

- [MAN-1](https://arcayn9-dev.youtrack.cloud/issue/MAN-1): Passkey sign-in and vault unlock remain deferred. The [design record](PASSKEY_IMPLEMENTATION.md) describes the saved local draft and outstanding verification.
- [MAN-2](https://arcayn9-dev.youtrack.cloud/issue/MAN-2): The edge-normalization fix and `--diagnostics` option remain in a saved local draft. The triggering statement still returned zero rows in the last reported check. The converter on `main` retains the 5,000-edge guard.

See the [technical debt index](TECH_DEBT.md) for both work items. Earlier test results belong to their local drafts.

## HDFC native-text bank-table adapter — 2026-11-28

Converter 0.3.0 adds `hdfc-bank-columns-v1` for the verified seven-column
Date/Narration/Chq.-Ref./Value Dt/Withdrawal/Deposit/Closing Balance layout.
It uses column geometry and booking-date anchors, preserves headerless-page
and cross-page narration/reference continuations, resolves two-digit years
against the declared period and validates the final summary plus every running
balance. Ambiguous rows, metadata changes, shifted columns, missing final pages
and inconsistent amounts fail closed without writing import JSON.

Independent fixtures cover six invented movements, exact narration/reference
attachment, leading zeros and genuine identical purchases. The user-designated
29-page sample yields all 399 movements, matching its printed debit/credit
counts, totals and closing balance. Whole-column narration/reference token
conservation is checked separately; it does not prove every real-sample
attachment or economic classification. The sample PDF and its extracted rows
remain outside the repository. Unknown source account kind stays unknown and
requires review; it is not guessed from the bank name or filename.

The former expected-failure acceptance markers are removed. The synthetic PDF
also passes the CLI → reviewed statement import → encrypted persistence →
reload → batch undo path. Scope remains this native-text layout, not scanned
HDFC statements, credit cards, ICICI/SBI profiles or universal bank support.
The deferred TD-002 edge-normalization/diagnostics stash was not restored, and
the existing 5,000-edge limit remains. No hosted deployment or real vault change
was performed. Tracking and verification evidence: YouTrack MAN-16 / MAN-A-29.


## Hosted HDFC PDF conversion — 2026-11-29

The authenticated conversion API and optional Worker configuration merged in
[PR #5](https://github.com/arcayn9/maniman/pull/5). The feature is disabled by
default. Hosted deployment and activation are on hold pending evaluation of a
no-cost option. See [MAN-17](https://arcayn9-dev.youtrack.cloud/issue/MAN-17)
and [the deployment runbook](CLOUDFLARE_DEPLOYMENT.md).

## Encrypted account numbers and transfer review — 2026-11-30

[PR #7](https://github.com/arcayn9/maniman/pull/7) added optional encrypted bank
account numbers. The account view shows the last four digits. Statement review
can suggest a possible self-transfer or link a confirmed opposite leg to its
existing transfer. Verification is recorded in
[MAN-25](https://arcayn9-dev.youtrack.cloud/issue/MAN-25).

# Finance Workspace

Approved direction: option 1, selected on 2026-11-21. Based on the Finance Workspace comparison in `output/design/maniman-ui-directions-preview.html` and UI/UX Pro Max guidance. Production screens show implemented features and recorded data; the comparison's synthetic roadmap metrics are not live functionality.

## Visual system

| Element | Light value |
| --- | --- |
| Page | `#f5f7fb` |
| Surface | `#ffffff` |
| Sidebar | `#18315b` |
| Active navigation | `#305185` |
| Primary action | `#244fb4` |
| Text | `#182c48` |
| Secondary text | `#53647b` |
| Border | `#dde4ee` |

System sans-serif, tabular monetary amounts, 6–8px corners, restrained borders and no decorative gradients or shadows. Semantic success/warning/error colors remain distinct from the blue brand. CSS variables in `styles.css` include the corresponding system dark-theme values. Navigation uses locally embedded Lucide SVGs; attribution is in `vendor/lucide-PROVENANCE.md`.

## Layout and interaction

- Desktop: 220px sidebar, grouped Workspace and Planning navigation, topbar period picker and primary Import statement action. Insights sits under Workspace. Vault operations are in a separate menu.
- Overview: recorded spending, income and net cash flow; import/review prompt; category and trend panels; confirmed statement coverage. Quick entry stays collapsed until requested.
- Transactions: searchable ledger with period, type, account and tag filters, actions to clear the search or reset filters, Date and Amount sorting, 50-row pages and an editor directly above the selected entry. Statements groups local uploads and review under Import and import management under History. Deletion uses a warning, explicit retention choices and projected balances.
- Accounts: balances are visible on arrival. Expand a row for activity and balance checkpoints, or use the named actions to add accounts, manage account types and record transfers.
- Settings: Preferences, Categories & tags, and Vault & sync each have a dedicated section. Account, category, and tag pickers in transaction and statement workflows support search and keyboard selection. Tag creation appears in the picker where users can apply a tag.
- Mobile at 720px and below: five bottom navigation items including Insights, App menu for secondary views, 16px form controls, 44px touch targets and ledger records that reflow without losing table semantics. Statement review presents one row per card with the date, description, amount, and treatment in view together.
- Vault: branded setup/unlock/recovery dialog, background inertness, contained keyboard focus, field-linked errors, selectable recovery key and password-manager support.

## Reporting honesty

The global Period filters monthly reports and the default ledger view. All history in Transactions shows every recorded date. Statement coverage displays only confirmed periods intersecting the selected month. Insights → Transaction report has its own date, account and direction filters. Selected month and All recorded history apply immediately. Custom dates apply after validation, and Report dates shows the effective range. All accounts excludes own-account transfers. An individual account shows the incoming or outgoing side of each transfer. Daily closing balance follows Period and uses its own account selector. Saved reports show the captured range, figures and coverage for the selected version. The latest version displays its freshness and offers a new version when inputs change. No baseline, priority or card-influence figures appear until their underlying features exist.

## Checks

Automated workspace regressions cover route persistence, async file/vault ownership safety, coverage filtering and ledger escaping/filter composition. Desktop and 375px rendering were inspected with isolated synthetic data. Physical-device, vault-dialog visual and live hosted multi-device checks remain release validation work.

## Typography and logo refinement — 2026-11-21

The Maniman mark is an M-shaped wallet frame: upright sides, a central fold, a separate horizontal bottom edge and a clasp. A small gap separates the M from the bottom edge so the letter remains distinct. The same master SVG (`icons/maniman-icon.svg`) appears in desktop navigation, the mobile header, vault access and the PWA icon.

The mobile secondary navigation uses a three-line SVG button with the accessible name “App menu”. Native disclosure state remains available to assistive technology. Summary values use a restrained 16–24px scale based on card width. Cards reflow before text collides; mobile ledger amounts occupy their own line. Digits never wrap or become ellipses. Exceptionally long values retain their full precision in a contained horizontal scroll area. At very narrow widths, period and import controls occupy separate rows.

The visible app header reads “Maniman”; the design-direction name is documentation only.

## Currency and action icons

New vaults and starter data default to Indian rupees (INR, ₹), formatted with Indian digit grouping. Saved currencies, including older records that used the former USD default, retain their original denomination.

Common actions use locally embedded Lucide SVGs: pencil, trash, plus, save, cancel, clear, undo, payment check and page chevrons. Each icon-only control keeps its existing event binding, a contextual accessible name, hover title and 44px hit area. Destructive controls use the semantic danger color. Workflow-specific statement commitment, import and authentication actions retain descriptive text.

## In-app User’s Guide

User’s Guide is available from the desktop sidebar and mobile App menu. Its numbered walkthroughs describe implemented features and explicit limits. Search and five topic groups filter headings and summaries. A topic expands when its heading or index link is selected. Context buttons open the relevant app screens. The guide ships in the offline app shell. `docs/USER_GUIDE.md` is generated from the same catalog and checked for drift by tests.

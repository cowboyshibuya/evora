# Workflow verification map

This maps critical outcomes to executable evidence. It is not a claim of complete feature coverage or production verification. Read current assertions and runner output before extending a journey.

| Journey                         | Required proof                                                                                                         | Existing evidence                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Sign-in and invitation          | Provider availability, rejected forged state/external return, verified recipient, persisted session                    | `tests/auth.spec.ts`, `tests/app.spec.ts`                                         |
| Company switching               | Active identity changes, foreign data inaccessible, viewers denied writes                                              | `tests/app.spec.ts`, `tests/workspace-improvements.spec.ts`                       |
| Transaction and company profile | Persist amounts and stable category, profile reuse, keyboard suggestion, reject foreign links                          | `tests/transaction-profiles.spec.ts`, `tests/domain.spec.ts`                      |
| Invoice and payment             | Preserve recorded totals, round lines, atomic idempotent payment, export original amounts                              | `tests/domain.spec.ts`, `tests/app.spec.ts`, `tests/transaction-profiles.spec.ts` |
| Documents and logo              | Validate uploads, enforce membership/admin roles, export original bytes                                                | `tests/app.spec.ts`, `tests/workspace-improvements.spec.ts`                       |
| Vendor logos                    | Reject private addresses at every redirect, limit size and type, keep logos inside the company, viewers cannot refresh | `tests/website-logo.spec.ts`, `tests/transaction-profiles.spec.ts`                |
| Calendar and quick add          | Dates preserved, shortcuts paused during typing/menus, touch and keyboard create actions                               | `tests/workspace-improvements.spec.ts`                                            |
| Language                        | System detection, persisted override, translated labels/dates/money, unchanged stored data and locale isolation        | `tests/localization.spec.ts`, `tests/localization-unit.spec.ts`                   |
| Design and harness              | Shared primitives, semantic tokens, translation coverage, checker rejects forbidden and accepts legitimate fixtures    | `tests/harness.spec.ts`, `scripts/check-project.ts`                               |
| Release                         | Validate bundle, migrate once, verify schema then publish; stop on failed stage                                        | `tests/deployment.spec.ts`, `tests/migrations.spec.ts`                            |

For new behavior, add allowed/denied and failure/retry coverage at the boundary that owns it. For UI, verify the action and persisted outcome as well as long French strings, empty/error states, narrow screens and focus behavior. A screenshot proves appearance only. Local tests do not verify production resource state or delivery of real email.

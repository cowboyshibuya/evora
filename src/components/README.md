# Shared UI patterns

Follow the reuse rule in [AGENTS.md](../../AGENTS.md). Search here before creating another implementation. Keep behavior and accessibility in shared components; let screens supply their business content.

| Pattern                                                                   | Shared implementation                 | Existing variations                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Search field                                                              | `ui/search-input.tsx`                 | `default`, `command`; one accessible label and value-change API                                   |
| Record tables                                                             | `ui/data-table.tsx`                   | `default`, `dashboard`, `invoice`; typed columns and row keys                                     |
| Table controls                                                            | `TableToolbar`, `TableFooter`         | Composed search, filters, counts and pagination actions                                           |
| Financial summaries                                                       | `summary-strip.tsx`                   | Three or four columns; semantic amount tones                                                      |
| Cash-flow charts                                                          | `cash-flow-chart.tsx`                 | `overview`, `report`; shared series, axes, tooltip and colors                                     |
| Any calculated number                                                     | `figure.tsx`                          | Opens to its formula, basis (fact or estimate) and records; "Not enough data" when unknown        |
| Short forms in a dialog                                                   | `form-dialog.tsx`                     | One busy, error and close behavior                                                                |
| Optional form fields                                                      | `ui/form-more.tsx`                    | Folded in create forms, open when editing; opens itself when a field inside is invalid            |
| Two or three short options                                                | `ui/segmented-control.tsx`            | Native radio buttons; direction, invoice type, language                                           |
| Settings rows                                                             | `settings-section.tsx`                | Title, effect and optional action beside the controls                                             |
| Future money                                                              | `expected-money.tsx`                  | `ExpectedTable` on Cash (first rows, then all) and Upcoming; `PlannedForm` for one-off amounts    |
| Landing page                                                              | `landing.tsx`, `landing-previews.tsx` | Public page; real components on `demoWorkspace` from `src/lib/demo.ts`, which also seeds the demo |
| Sign-in and landing motion                                                | `living-tree.tsx`, `pixel-text.tsx`   | The animated oak and the headline that resolves word by word; both still under reduced motion     |
| Page entrance                                                             | `page-arrival.tsx`                    | Once per page and company; styles in `.page-arriving`                                             |
| Illustration                                                              | `halftone.tsx`                        | `Halftone` in `light` or `color`; `HalftoneFill` under chart lines                                |
| Repeating money                                                           | `repeating-form.tsx`                  | One form for money in and out                                                                     |
| Project name                                                              | `project-field.tsx`                   | Suggests names in use                                                                             |
| Forecast chart                                                            | `forecast-chart.tsx`                  | Shares axes and tooltip with `cash-flow-chart.tsx`                                                |
| Avatars                                                                   | `Avatar` in `common.tsx`              | `default`, `party`; optional picture, falls back to initials                                      |
| Client and supplier logos                                                 | `PartyAvatar` in `common.tsx`         | Logo of the linked or same-named profile, else initials; lookup in `use-profile-logo.ts`          |
| Company identity                                                          | `company-logo.tsx`                    | `CompanyAvatar`, shared onboarding/settings `CompanyLogoUpload`; validated raster images          |
| Quick add                                                                 | `quick-add-menu.tsx`                  | Toolbar and calendar-day menus, shared shortcut labels; actions in `src/lib/quick-actions.ts`     |
| Branding                                                                  | `Logo` in `common.tsx`                | Default logo                                                                                      |
| Dialogs                                                                   | `ui/dialog.tsx`                       | `default`, `wide`, `note`, `search`; one close button, focus and description implementation       |
| Page actions, section headings, empty states, statuses and record actions | `common.tsx`                          | Page titles live in the top bar; section headings are title-only with an action slot              |

Use semantic CSS tokens and these components' existing classes instead of copying styles to a page. Add a typed variant when an actual caller needs another presentation; avoid speculative variants and unrelated configuration flags.

Business rules belong in `src/lib`, not UI modules. Cash figures are calculated once in `cash-view.ts` and read through `useCash`; change records through `useCompanyApi`. Invoice line rounding, totals and due status live in `invoices.ts`; company access rules live in `permissions.ts`; currency and financial-year choices live in `company-options.ts`. The API validates inputs and enforces the shared permission rules independently of the UI.

Company profile suggestions live in `company-profile-field.tsx`; Contacts owns saved profiles. Localization lives in `src/lib/i18n`: subscribe with `useI18n()` and translate complete messages at display time. Select values, statuses, periods, permissions and user content remain canonical. Follow [DESIGN.md](../../DESIGN.md) and the [localization contract](../../docs/localization.md) before extending these patterns.

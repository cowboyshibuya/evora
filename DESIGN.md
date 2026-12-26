# Evora design and interaction system

Evora gives small companies a calm place to understand money, keep documents and plan work. Financial correctness and an obvious next action matter more than decoration. This describes the implemented product, not a proposed redesign. Read [standards](docs/standards.md) for the shared working philosophy.

## Source of truth

1. Inspect the existing component for the same job and its callers.
2. Use [shared application patterns](src/components/README.md) and `src/components/ui`.
3. Use the semantic tokens and existing classes in `src/styles.css`.
4. Extend a small typed variant or a composition slot when a real caller needs it.

Keep one implementation of behavior, accessibility, loading, empty, error and disabled states. Do not copy a table, modal, selector, search field, summary strip, avatar or chart foundation. Do not add another icon, font, animation or component library for a routine variation.

## Visual language

- Two typefaces. **Source Serif 4** (`--font-display`) sets page titles, dialog titles and headline figures at regular weight. **Geist** sets everything else, at 13–16px; 11–12px is for secondary details only. Use tabular numerals for comparable amounts; permit longer French labels to wrap.
- An ivory page, near-black ink and one green. Primary buttons are ink; green marks the selected item, links and money coming in. Amber warns and red reports errors. Use `--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`, `--primary`, and the existing semantic state tokens. Exact values live in CSS.
- `--brand` fills whole surfaces only: the cash card on Overview, the sign-in panel and the opening panel of the landing page. Use at most one on a screen. Marks and text on a page use `--primary` or the chart tokens, which stay readable in dark mode.
- The illustration is a cork oak printed in small marks (`halftone.tsx`). It appears on brand surfaces, while loading and before the first company exists; charts repeat the dots under their main line. Do not scatter it as decoration.
- Theme follows the operating system by default. Light/dark overrides are personal browser preferences. Dark is warm graphite rather than tinted green: surfaces are neutral, and green stays an accent. Theme tokens hang on `data-theme`, so a preview can show the other theme. Both modes must cover dialogs, menus, chart tooltips, authentication and form controls.
- Space and a small change of surface express structure. Panels have no border or shadow; hairlines separate rows; shadows belong to floating layers only. Categories and statuses are plain text, not boxed badges. Do not stack decorative cards or invent per-screen colors, radii or spacing systems.
- The top bar carries the page’s one title, beside its section tabs; the page itself opens with its useful controls. Do not repeat the title in the page or show the company name there: the workspace switcher already does. Modal headers show the title and close action, with accessible descriptions kept visually hidden. Never reintroduce a subtitle merely to fill space.
- The sidebar opens with the workspace switcher; the product name is not repeated in the shell. It follows the [Jutsu](https://jutsu.cowboyshibuya.dev/docs/) frame: 232px wide with 16px sides, a 32px header, 28px rows one pixel apart, and a 14px glyph in a 16px slot. Labels stay at Evora’s 13px. Hover and selection change only surface and ink. Search lives in the top bar and on ⌘ K.
- The sidebar has one link for each section. Related pages, such as Cash, Upcoming, Repeating and Spending, sit side by side in the top bar. Add a page to `sections` in `workspace-app.tsx`; search always lists every page.
- Settings and help open from the profile menu, not the sidebar. A settings tab is one full-width panel of `SettingsSection` rows: the subject and what it affects on the left, its controls on the right.
- Show a figure once on a screen. Give each view one primary action and keep the others quiet.
- Keep the workspace switcher concise: company identity, selection, and switching controls. The sidebar folds away completely on desktop, from the top bar or with ⌘ B; mobile keeps the full navigation drawer and usable names.

## Information and scope

Name the period and population behind financial figures. Zero is valid; missing information is not zero. Search and pagination must not accidentally change a company-wide total. Keep invoice totals distinct from recorded cash movement. Do not imply that a bookkeeping summary is a filed tax return.

Contacts are the reusable company profiles for clients, suppliers and partners. Reuse the company profile field in invoices and transactions; preserve historical descriptions, amounts and dates when profiles change. A locale change translates labels, never stored names, statuses, keys, categories or accounting data.

## Interaction contract

- Use native elements and existing Radix primitives for keyboard behavior, focus, escape, outside interaction and overlays. Accessible names use the selected language.
- Disable duplicate submissions and preserve input on recoverable failures. Show pending, success and actionable errors where the work happens.
- Create forms show the fields a record needs, then fold the rest into `FormMore`, whose line names what is inside. Editing starts unfolded. Never fold a required field that starts empty.
- In a dialog the title and actions stay in view and only the body scrolls, without a scrollbar; its edge fades when there is more.
- Keep destructive actions in an overflow menu or a clearly separated action area, with a consequence and confirmation.
- Hover enhances an interaction; touch and keyboard must work independently. Verify narrow screens, long names, French text, focus order and reduced motion for affected flows.
- One button shape: 32px high (40px on touch) with a 10px radius. The outlined button is the default for actions, including links in a panel heading; ink is kept for the one primary action. A trailing arrow leans the way it leads on hover.
- Keyboard focus is a thin one-pixel ring; fields show it with their border. It grows when the system asks for more contrast.
- A new page settles block by block in reading order (`page-arrival.tsx`). Filters, sorting and refreshed data never replay it, and the shell stays still.
- The landing page (`landing.tsx`) wears the sign-in panel at full width. Its pictures are the app’s own components on the sample company (`landing-previews.tsx`), hidden from assistive technology and inert. It follows the browser’s language; the language setting stays in the workspace. Say only what the app does today, and keep every word in the server’s HTML.
- The sign-in panel and the landing hero are the only places with ambient motion: the oak resolves from pixels, sways and drops leaves under the pointer (`living-tree.tsx`). It rests when scrolled out of view. Reduced motion shows the printed oak.
- Otherwise, animate only to explain a state change. Name transition properties; never use `transition: all` or `transition-all`. Respect reduced motion.
- Icons use Lucide and `currentColor`. Color is never the sole status cue.

## Copy and localization

Use sentence case and concrete action labels. French uses consistent professional “vous”: transaction, facture client, facture fournisseur, recettes, dépenses, TVA, entreprise, espace de travail. Preserve the product's quiet warmth without adding jokes to errors or destructive actions.

Use the [localization contract](docs/localization.md). Full messages own word order and pluralization. Translate navigation, options, status labels, placeholders, validation, toasts, accessible names and human-facing exports. User-entered content and machine-readable export identifiers remain unchanged.

## Evidence

For a changed interaction, verify the observable workflow, not just its markup. Record relevant default, pending, empty, error, denied, keyboard, mobile and English/French states. Static guards establish consistency only; browser checks establish rendered behavior. See the [verification map](docs/verification.md).

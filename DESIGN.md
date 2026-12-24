# Evora design and interaction system

Evora gives small companies a calm place to understand money, keep documents and plan work. Financial correctness and an obvious next action matter more than decoration. This describes the implemented product, not a proposed redesign. Read [standards](docs/standards.md) for the shared working philosophy.

## Source of truth

1. Inspect the existing component for the same job and its callers.
2. Use [shared application patterns](src/components/README.md) and `src/components/ui`.
3. Use the semantic tokens and existing classes in `src/styles.css`.
4. Extend a small typed variant or a composition slot when a real caller needs it.

Keep one implementation of behavior, accessibility, loading, empty, error and disabled states. Do not copy a table, modal, selector, search field, summary strip, avatar or chart foundation. Do not add another icon, font, animation or component library for a routine variation.

## Visual language

- Geist Variable is the interface font. Keep the existing compact typography and spacing. Use tabular numerals for comparable amounts; permit longer French labels to wrap.
- Neutral surfaces, restrained green actions, amber warnings and red errors. Use `--background`, `--card`, `--foreground`, `--muted-foreground`, `--border`, `--primary`, and the existing semantic state tokens. Exact values live in CSS.
- Theme follows the operating system by default. Light/dark overrides are personal browser preferences. Both modes must cover dialogs, menus, chart tooltips, authentication and form controls.
- Borders express structure; subtle shadows express elevation. Do not stack decorative cards or invent per-screen colors, radii or spacing systems.
- Lead pages with one title and their useful controls. Modal headers show the title and close action, with accessible descriptions kept visually hidden. Never reintroduce a subtitle merely to fill space.
- Keep the workspace switcher concise: company identity, selection, and switching controls. The sidebar can collapse on desktop; mobile keeps the full navigation drawer and usable names.

## Information and scope

Name the period and population behind financial figures. Zero is valid; missing information is not zero. Search and pagination must not accidentally change a company-wide total. Keep invoice totals distinct from recorded cash movement. Do not imply that a bookkeeping summary is a filed tax return.

Contacts are the reusable company profiles for clients, suppliers and partners. Reuse the company profile field in invoices and transactions; preserve historical descriptions, amounts and dates when profiles change. A locale change translates labels, never stored names, statuses, keys, categories or accounting data.

## Interaction contract

- Use native elements and existing Radix primitives for keyboard behavior, focus, escape, outside interaction and overlays. Accessible names use the selected language.
- Disable duplicate submissions and preserve input on recoverable failures. Show pending, success and actionable errors where the work happens.
- Keep destructive actions in an overflow menu or a clearly separated action area, with a consequence and confirmation.
- Hover enhances an interaction; touch and keyboard must work independently. Verify narrow screens, long names, French text, focus order and reduced motion for affected flows.
- Animate only to explain a state change. Name transition properties; never use `transition: all` or `transition-all`. Respect reduced motion.
- Icons use Lucide and `currentColor`. Color is never the sole status cue.

## Copy and localization

Use sentence case and concrete action labels. French uses consistent professional “vous”: transaction, facture client, facture fournisseur, recettes, dépenses, TVA, entreprise, espace de travail. Preserve the product's quiet warmth without adding jokes to errors or destructive actions.

Use the [localization contract](docs/localization.md). Full messages own word order and pluralization. Translate navigation, options, status labels, placeholders, validation, toasts, accessible names and human-facing exports. User-entered content and machine-readable export identifiers remain unchanged.

## Evidence

For a changed interaction, verify the observable workflow, not just its markup. Record relevant default, pending, empty, error, denied, keyboard, mobile and English/French states. Static guards establish consistency only; browser checks establish rendered behavior. See the [verification map](docs/verification.md).

# Localization contract

Evora supports English and French. `src/lib/i18n/index.ts` owns language resolution, translation/interpolation and locale formatting; `react.tsx` owns the personal browser preference and live context. `fr.json` maps English source messages to French. English is also the readable fallback for missing external/provider messages. No translation service or network request is required.

## Preference and rendering

Use the first supported browser language when the preference is System, falling back to English. The explicit English/French setting persists under `evora:language` and takes precedence over the browser. `languagechange` and cross-tab preference changes are observed. Keep `html.lang` and page metadata consistent. Initial hydration matches the server's English markup, then resolves the browser preference; do not share mutable locale state between server requests.

Components displaying localized content subscribe through `useI18n()`. `t(message, values)` reads the active browser presentation locale; pure/server callers use `translate(message, values, locale)` explicitly. Never cache a translated label at module scope. Keep unknown provider errors readable.

Use complete source messages with named placeholders, for example `t("Save {name} as a company profile", { name })`. Use `plural(count, singularMessage, pluralMessage)` for counts; French zero uses its singular rule. Keep user-supplied values out of catalog keys. React escapes inserted values. Static keys and placeholder arguments are checked by `harness:check`; dynamic domain labels require catalog review and behavior tests.

## Stable data

Never translate company/contact names, invoice descriptions, notes, IDs, URLs, currency codes, ISO dates, permissions or persisted category/status values. Domain Select values remain canonical; their visible labels are translated. Formatting uses the active locale (`fr-BE`/`en-IE`) independently of the company's currency. Calculations remain integer cents. Date-fns display formatting uses the corresponding locale; storage and comparisons remain ISO.

CSV/JSON/archive paths retain stable field identifiers for interchange and round trips. Human-facing spreadsheet headers and PDF labels can follow the selected language. Test both formats and amounts; translation must never change a recorded amount or original document.

## Adding copy or a language

Add a complete English source message and its French value, including accessible labels, errors and empty states. Keep interpolation names identical. Add domain option labels to the catalog without changing their values. Run `bun run harness:check` and the localization tests. A new supported language also needs preference resolution, Intl/date-fns locale registration, plural/format tests and a browser journey. Do not silently advertise an incomplete locale.

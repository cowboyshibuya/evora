# Testing contract

Use the existing `@playwright/test` runner with explicit imports for every `tests/*.spec.ts` file. Do not introduce a second runner or a DOM simulation library. Test pure logic without a browser through `tests/unit.config.ts`; browser/API journeys use `playwright.config.ts` and the disposable local application.

## Required evidence by change

- **Money:** line-level rounding, VAT, recorded invoice totals, signs, currency formatting, retries and payment idempotency.
- **Access or persistence:** allowed, denied, signed-out, foreign-company, missing/deleted and stale-record cases as relevant. Assert persisted results through the API/database boundary.
- **UI:** the action and resulting state, keyboard operation, mobile reflow and accessible labels. Use existing axe checks where relevant.
- **Localization:** key coverage, interpolation and placeholder parity, French plurals, browser language detection, persisted overrides, stable stored values, date/currency formats and visible French workflows.
- **Harness detectors:** a forbidden fixture must fail and a legitimate fixture must pass. Test missing inventory files, malformed source, untranslated text and broken translation arguments. Do not claim a regex proves authorization.

Use uniquely named local fixtures. Never reset shared state, call real payment services or send real email to make a test pass. Keep machine-readable export fields and ISO dates stable.

## Commands

`bun run check` runs static guards, typechecking and browser-free tests. `bun run validate` adds the full browser/API suite and the production build. `bun run build:ci` remains the release build gate including deployment preflight. See [harness](harness.md) for command ownership and limits.

Register every new browser-free spec in `tests/unit.config.ts`. The harness checks runner imports and discovery so a new test is not silently omitted. Keep expectations about behavior, not a snapshot of implementation syntax. Report the exact stage when a check cannot run.

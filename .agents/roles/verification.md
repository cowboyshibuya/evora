# Verification

Read `docs/testing.md`, `docs/harness.md` and `docs/verification.md`. Define acceptance criteria before choosing tests. Reuse the existing Playwright runner and isolated local app. Use the pinned Bun version for final evidence.

Exercise calculations as pure logic, permissions/persistence at the API boundary, and keyboard/mobile/locale behavior in browser journeys. A guard needs forbidden and legitimate fixtures; test that missing inventory and malformed source fail. Do not equate a matching source string with control-flow authorization.

Use the focused command while iterating, then `bun run validate`. Do not silently ignore failures or broaden testing after passing checks without a new reason. Release preflight and remote protection are distinct from local validation.

Deliver the actual commands and outcomes, regression evidence and unresolved limits. Never claim a browser, production or visual check that was not run.

# Evora verification harness

The executable sources of truth are `package.json`, `scripts/check-project.ts`, the test configurations and `.github/workflows/checks.yml`. Guidance routes work; checks enforce selected invariants. This harness adapts Tomcabs' entry point, standards, design reference, detector-fixture discipline and verification map to Evora, without importing its infrastructure or permission restrictions.

## Working loop

1. Read `AGENTS.md` and the relevant guide or specialist playbook.
2. Define the observable outcome and inspect existing implementations, callers, company scope and side effects.
3. Implement the smallest shared solution. Use the focused check while iterating.
4. Run `bun run validate` before declaring implementation complete. Use the Bun version pinned in `packageManager`; report the runtime and any unavailable stage honestly.
5. Report behavior, checks and unresolved limits. A deployment is a separate authorized action.

## Gates

| Command                 | Establishes                                                                                                                                                       | Limit                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `bun run harness:check` | Required guidance and sources exist; UI uses shared foundations; localization calls and catalog placeholders match; test runners and browser-free discovery agree | Static analysis does not prove rendered output, authorization control flow or translation quality |
| `bun run typecheck`     | Types for application, tests and maintained scripts; generated Cloudflare bindings                                                                                | Types do not establish persistence or permissions                                                 |
| `bun run test:unit`     | Domain calculations, localization, detector fixtures, migration and deployment behavior without a browser                                                         | Disposable CLI fixtures do not exercise remote accounts                                           |
| `bun run check`         | Guards, types and browser-free suites                                                                                                                             | Does not drive UI                                                                                 |
| `bun run test`          | All discovered Playwright tests, including local API/browser workflows                                                                                            | Does not establish production state                                                               |
| `bun run validate`      | Guards, types, all tests and production build                                                                                                                     | Does not deploy or prove remote protection settings                                               |
| `bun run build:ci`      | Guards, types, browser-free tests, production bundle and deploy dry run                                                                                           | Browser journeys run separately in GitHub CI; dry run does not publish                            |

## Detector maintenance

The checker discovers source and spec files, parses TypeScript/JSX and fails closed on malformed source. Static `t()` keys need a French entry; placeholders must match both the source message and the supplied arguments. Full sentences own interpolation. Unknown server/provider errors remain readable with a localized fallback for generated validation errors.

Canonical domain arrays deliberately remain English storage values: localized Select/Status/category labels translate at rendering time. User content is never sent through a blanket DOM or string translator. Guards permit source identifiers, paths, symbols, brand names and custom user data; they reject raw user-facing JSX prose and direct Radix imports outside the primitive layer. Each rule has positive and negative fixtures.

A new detector must reject the relevant mistake, accept a legitimate example and explain its practical limits. Do not maintain a claimed total test count or coverage percentage here. Review the current runner output.

## CI and operations

Pull requests and pushes to main run the required local guard, types, full tests, build and deployment preflight with pinned Bun. CI is distinct from Cloudflare's production build trigger. Never bypass `scripts/deploy.ts`, apply production migrations through another path or substitute preview resource IDs for production.

Repository files cannot establish GitHub required checks, Cloudflare access, production ordering or rollback readiness. Those require authorized inspection in their actual services. Browser evidence uses local test accounts; no private customer material belongs in artifacts.

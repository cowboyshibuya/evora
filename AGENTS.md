# Evora project instructions

## Repository map and domain terms

- `src/components/ui`: shared accessible primitives; `src/components`: application workflows.
- `src/lib`: shared calculations, permissions, validation, profiles, options, exports and localization.
- `src/server`: authentication, authorized API operations, schema and local database setup.
- `migrations`: forward SQL migrations; `config/production.ts`: production resource identifiers.
- `tests`: Playwright pure/domain, API and browser suites; `scripts`: maintained checks and deployment.
- `DESIGN.md` and `docs`: canonical product guidance and verification contracts; `.agents`: focused role playbooks.

A **company/workspace** is the isolated accounting and collaboration scope. A **contact/company profile** is a reusable client, supplier or partner inside it. A **transaction** is a signed cash movement; a payment linked to an invoice is server-created and locked. **Receivable invoices** are client sales; **payable invoices** are supplier bills. A **reminder** is stored as `kind: "event"`. A **locale** controls presentation, never storage or permissions.

## Reuse and UI/UX consistency — required

- Before adding or changing a component, function, hook, type, constant, or style, search for an existing implementation and its callers.
- Do not introduce useless duplicates. Reuse shared components and functions; consolidate existing duplicate implementations when changing that area.
- When an existing pattern needs a different presentation, extend it with a small, typed variant or an explicit composition slot. Keep one implementation of its behavior, accessibility, loading, empty, error, and disabled states.
- Use shared UI primitives in `src/components/ui`, shared application components, semantic design tokens, and existing spacing and typography conventions. Keep equivalent interactions consistent throughout the app.
- Financial calculations, permissions, validation, and domain options must have a shared source of truth in `src/lib` used by both browser and server code where appropriate. The server must still validate input and enforce authorization.
- Extract a shared abstraction for repeated behavior or a repeated visual pattern. Do not create speculative variants, unused helpers, or a large configurable component for unrelated workflows. Similar markup is acceptable when it represents different behavior and sharing would make the code harder to understand.
- Remove imports, helpers, props, and styles made obsolete by a refactor. Update all affected callers and run the relevant checks.

## Jutsu

The `interface` and `workflow` skill groups from [Jutsu](https://jutsu.cowboyshibuya.dev/docs/) are enabled for this project in `.claude/settings.json`. Use the matching skill for page headers, responsive layouts, tables, menus and motion. The rules in this file and Evora's existing tokens and components take precedence; do not install Jutsu's token registry alongside them.

## Tooling and verification

- Use **Bun** for dependencies and scripts. Commit `bun.lock`; do not create npm, pnpm, or Yarn lockfiles.
- Run `bun run typecheck`, relevant tests, and `bun run build` after changes to shared behavior. Keep meaningful coverage for money rounding, company isolation, permissions, exports, and keyboard/mobile interactions.
- Preserve existing app behavior and page layouts during refactors unless a behavior change is explicitly part of the request.
- Never commit credentials, local database state, or real company documents.
- Production releases use `bun run build:ci` followed by `bun run deploy`. Keep the migration-before-publication checks in `scripts/deploy.ts`; do not bypass them with a direct deploy command. Keep production resource identifiers in `config/production.ts` and use separate resources for previews.

## Cloudflare CLI - cf - v20260928

`cf` is Cloudflare's current CLI and covers the whole Cloudflare platform. Prefer it over Wrangler: create projects with `cf init`, develop with `cf dev`, deploy with `cf deploy`, and manage account resources with `cf <product> …` (for example `cf d1 list`).

Wrangler is only for projects that already use it — a `wrangler.jsonc`, `wrangler.json` or `wrangler.toml` file — or when the user asks for it. Keep using Wrangler in those projects unless asked to migrate, and use `cf migrate` in this case.

`cf` commands differ from Wrangler's; check `cf --help` or `cf cli search <what you want to do>` instead of guessing. If a `cf` command fails in a project that doesn't use Wrangler, don't fall back to Wrangler (including `npx wrangler`) without offering to report it.

The CLI is a project development dependency: use `bun run cf …`. Bun manages its installation; the CLI itself uses its Node.js executable.

## Working philosophy and harness

Define the observable outcome before changing non-trivial behavior. Inspect callers, permissions and side effects. Prefer deletion and reuse over speculative abstractions. Keep validation, authorization, accessibility and data-loss prevention intact. Turn repeated corrections into shared code, types and executable checks before adding prose.

Read only the guidance relevant to the task:

| Work                                     | Canonical guide                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| Product and engineering judgment         | [Standards v0.1](docs/standards.md)                                           |
| UI, interaction, visual style            | [Design system](DESIGN.md), [shared patterns](src/components/README.md)       |
| Language, copy and formatting            | [Localization contract](docs/localization.md)                                 |
| Authorization and operational boundaries | [Permissions](docs/permissions.md)                                            |
| Tests and regression evidence            | [Testing contract](docs/testing.md), [verification map](docs/verification.md) |
| Checks and completion                    | [Harness](docs/harness.md)                                                    |
| Focused specialist work                  | [Agent playbooks](.agents/README.md)                                          |

Use the Bun version pinned in `packageManager`. Run `bun run check` while iterating and `bun run validate` before declaring implementation complete. New harness detectors need allowed and forbidden fixtures; never claim runtime or visual verification from a source scan. Do not silently skip failed checks. Report the user-visible result, checks actually run and any remaining uncertainty.

English/French presentation must preserve canonical domain values and user content. Use shared locale helpers, complete messages and plural rules; never cache translated text at module scope or translate the DOM after rendering. A language preference does not alter financial calculations or company permissions.

No new routine approval flow is implied by these guides. Honor the user's authorized scope, preserve unrelated edits and keep remote writes, publication, production data and destructive actions within that scope. Specialist playbooks do not change runtime permissions.

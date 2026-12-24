# Evora standards v0.1

Adapted on 6 November 2026 from Tomcabs' shared standards v0.1. Evora's accounting model, visual system, Bun tooling and Cloudflare deployment contract take precedence over the reference application's implementation. This is a repository-owned snapshot; it does not depend on another checkout.

1. **Investigate before changing.** Define the observable outcome, inspect every caller, permissions and side effects, and fix the shared cause.
2. **Reuse and subtract first.** Prefer existing components, domain modules and installed platform capabilities. Avoid speculative wrappers, dependencies and configuration. Remove obsolete competing code.
3. **Every element earns its place.** Lead with the fact or action that answers the person's immediate question. Do not repeat headings or facts as explanatory decoration.
4. **Numbers explain their scope.** Name the company, period and meaningful population. Preserve money in integer minor units, recorded invoice totals, rounding, and the distinction between cash and unpaid invoices.
5. **Boundaries remain enforced.** Authenticate, validate and authorize server requests. Scope data and files to company membership. A hidden button is not authorization.
6. **States and consequences are explicit.** Preserve recoverable input, prevent duplicate submissions, explain failures and confirm destructive changes. Keyboard, touch, focus and readable French are part of the workflow.
7. **Prove behavior at its boundary.** Pure tests for calculations; real API/database tests for persistence, isolation and payments; browser journeys for interaction and accessibility. A source scan cannot establish runtime permission enforcement.
8. **Make evidence reviewable.** Report the result, checks actually run and remaining limits. Keep one concern per change. Do not silently skip a failed stage or claim production verification from a local build.
9. **Turn repeated corrections into structure.** Prefer removing duplication, then types, then executable guards, before adding instructions. New detectors need both legitimate and forbidden fixtures. Do not damage shared working files to demonstrate a failure.
10. **Keep judgment honest.** Challenge assumptions with evidence. Version requirements in the repository so local and cloud agents receive the same guidance. Delete obsolete rules rather than accumulating exceptions.

## Adoption notes

Evora retains its current layouts, light/dark theme, existing Playwright runner and browser workflow. Tomcabs' taxi roles, Supabase/RLS, monorepo packages, deployment commands, browser opt-in rule and restrictions on particular CSS files are not adopted. No new approval gate is created for ordinary reversible implementation or local checks. Production writes, releases, publication and destructive operations require authorization appropriate to the actual task.

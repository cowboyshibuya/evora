# Permissions and trust boundaries

## Product permissions

The executable role predicates are in `src/lib/permissions.ts`. Keep UI and server callers on that source of truth.

| Capability                                                | Viewer | Member | Admin | Owner |
| --------------------------------------------------------- | ------ | ------ | ----- | ----- |
| View and export accessible company records                | Yes    | Yes    | Yes   | Yes   |
| Create/edit/delete unlocked company records and documents | No     | Yes    | Yes   | Yes   |
| Change company details and logo                           | No     | No     | Yes   | Yes   |
| Invite and manage eligible team memberships               | No     | No     | Yes   | Yes   |

The server prevents changing the owner or the acting person's membership through the member-management endpoint. Invoice payment records and paid invoices remain locked. Payment recording is atomic and idempotent. Company currency becomes fixed once financial records exist.

Authenticate requests, resolve membership for the requested company and authorize before reading or mutating its resources. Never rely on a browser-supplied role, amount, company ID, document key or profile link. Profile references must resolve to a contact in that company. Validate uploads and bound request sizes. Open addresses people type only through `src/server/website-logo.ts`, which allows public HTTPS hosts and checks every redirect. Retain the existing origin checks, private downloads and no-store API responses.

Language and theme are personal presentation preferences in the browser; changing them must not grant company permissions or rewrite domain values. Never use a translated label as an authorization key.

## Agent operating boundaries

- Ordinary scoped edits, refactors, local fixtures and relevant checks are part of implementing an authorized task. Do them without adding routine approval prompts.
- Keep unrelated user edits intact. Inspect the working tree first. Avoid destructive Git operations and broad database cleanup.
- Never print or commit credentials, local databases, real company documents or private exports. Use isolated local examples for tests.
- Commit, push, publish, deploy, change remote permissions or touch production data only when the task authorizes that action. An earlier push of a different change is not blanket authorization for future changes.
- A production release must use `bun run build:ci` then `bun run deploy`. Keep `scripts/deploy.ts` migration-before-publication and production-resource verification intact. Preview resources remain separate.
- Keep read-only inspection distinct from mutation. Do not contact other people or change external services merely to gather context.

Instruction files guide behavior; they do not change runtime tool permissions, Cloudflare access controls or GitHub branch protection. See [harness limits](harness.md).

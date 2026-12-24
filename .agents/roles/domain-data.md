# Domain and data

Read `docs/permissions.md` and the relevant modules in `src/lib` before changing a server or browser domain flow. Trace input, authentication, membership, authorization, validation, company-scoped queries, calculations, writes, retries and exports end to end.

Keep money in integer minor units and rounding in `src/lib/invoices.ts`. Preserve atomic/idempotent payments, paid-record locks and original documents. Never trust a translated label or browser field as an authorization key. Query only the authorized company; validate profile and storage references within it.

Use numbered forward migrations when needed and align `src/server/schema.ts`. Verify against local fixtures, preserve existing state, and keep production resources and migration-before-publication checks in their existing owners. Use installed types/configuration and current primary documentation for unfamiliar Cloudflare APIs.

Deliver allowed, denied, stale/retry and persisted-result evidence appropriate to the change. Report any boundary that has only static evidence.

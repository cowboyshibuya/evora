import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { addMonths, format } from "date-fns";
import type { database } from "./db";
import { companies, payouts, plans, stripeConnections } from "./schema";
import { fail, HttpError, json, safeBody } from "./http";
import { decryptToken, encryptToken } from "./secrets";
import { stripeList } from "./stripe-client";
import {
  payoutBreakdown,
  payoutFromStripe,
  plansFromStripe,
  type StripeBalanceTransaction,
  type StripeInvoice,
  type StripePayout,
  type StripeRefund,
  type StripeSubscription,
} from "../lib/stripe";
import {
  planInput,
  spendingRulesInput,
  stripeKeyInput,
  taxReserveInput,
} from "../lib/validation";
import type { Company, Payout, StripeConnection } from "../lib/types";

type Database = ReturnType<typeof database>;
type Listed<T> = T & { id: string };

/** Each payout needs its own request, so older ones follow in later syncs. */
const BREAKDOWNS_PER_SYNC = 20;

/** What the browser may know about the connection. Never the key. */
export async function stripeConnection(
  db: Database,
  companyId?: string,
): Promise<StripeConnection | null> {
  if (!companyId) return null;
  const [connection] = await db
    .select({
      hint: stripeConnections.hint,
      live: stripeConnections.live,
      lastSyncedAt: stripeConnections.lastSyncedAt,
      lastError: stripeConnections.lastError,
      skipped: stripeConnections.skipped,
    })
    .from(stripeConnections)
    .where(eq(stripeConnections.companyId, companyId));
  return connection ?? null;
}

async function syncStripe(db: Database, companyId: string, key: string) {
  const now = new Date(),
    since = String(Math.floor(addMonths(now, -37).getTime() / 1000));
  const [subscriptions, invoices, refunds, listed, knownPlans, knownPayouts] =
    await Promise.all([
      stripeList<StripeSubscription>(key, "subscriptions", {
        status: "all",
        "expand[]": "data.customer",
      }),
      stripeList<StripeInvoice>(key, "invoices", {
        status: "paid",
        "created[gte]": since,
      }),
      stripeList<Listed<StripeRefund>>(key, "refunds", {
        "created[gte]": since,
        "expand[]": "data.charge",
      }),
      stripeList<StripePayout>(key, "payouts", { "created[gte]": since }),
      db.select().from(plans).where(eq(plans.companyId, companyId)),
      db.select().from(payouts).where(eq(payouts.companyId, companyId)),
    ]);
  const { plans: synced, skipped } = plansFromStripe(
    subscriptions,
    invoices,
    refunds,
    knownPlans,
    format(now, "yyyy-MM-dd"),
  );
  const described = new Set(
    knownPayouts.filter((p) => p.gross !== null).map((p) => p.externalId),
  );
  const rows: Omit<Payout, "id">[] = listed.map(payoutFromStripe);
  const missing = rows
    .filter((p) => p.status === "paid" && !described.has(p.externalId))
    .sort((a, b) => b.arrivalDate.localeCompare(a.arrivalDate))
    .slice(0, BREAKDOWNS_PER_SYNC);
  for (const payout of missing)
    Object.assign(
      payout,
      payoutBreakdown(
        await stripeList<Listed<StripeBalanceTransaction>>(
          key,
          "balance_transactions",
          { payout: payout.externalId },
        ),
      ),
    );
  const timestamp = now.toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM plans WHERE company_id = ?1 AND source = 'stripe'",
    ).bind(companyId),
    env.DB.prepare(
      `INSERT INTO plans (id, company_id, source, external_id, customer, customer_ref, currency, start_date, end_date, late, prices, terms, created_at)
      SELECT json_extract(value, '$.id'), ?1, 'stripe', json_extract(value, '$.externalId'), json_extract(value, '$.customer'), json_extract(value, '$.customerRef'),
        json_extract(value, '$.currency'), json_extract(value, '$.startDate'), json_extract(value, '$.endDate'), json_extract(value, '$.late'),
        json_extract(value, '$.prices'), json_extract(value, '$.terms'), ?2 FROM json_each(?3)`,
    ).bind(
      companyId,
      timestamp,
      JSON.stringify(
        synced.map((plan) => ({
          ...plan,
          id:
            knownPlans.find((k) => k.externalId === plan.externalId)?.id ??
            crypto.randomUUID(),
        })),
      ),
    ),
    env.DB.prepare(
      `INSERT INTO payouts (id, company_id, external_id, amount, currency, arrival_date, status, gross, fees, refunds, other)
      SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.externalId'), json_extract(value, '$.amount'), json_extract(value, '$.currency'),
        json_extract(value, '$.arrivalDate'), json_extract(value, '$.status'), json_extract(value, '$.gross'), json_extract(value, '$.fees'),
        json_extract(value, '$.refunds'), json_extract(value, '$.other') FROM json_each(?2) WHERE true
      ON CONFLICT(company_id, external_id) DO UPDATE SET amount = excluded.amount, arrival_date = excluded.arrival_date, status = excluded.status,
        gross = COALESCE(excluded.gross, gross), fees = COALESCE(excluded.fees, fees), refunds = COALESCE(excluded.refunds, refunds), other = COALESCE(excluded.other, other)`,
    ).bind(
      companyId,
      JSON.stringify(rows.map((p) => ({ ...p, id: crypto.randomUUID() }))),
    ),
    env.DB.prepare(
      "UPDATE stripe_connections SET last_synced_at = ?2, last_error = '', skipped = ?3 WHERE company_id = ?1",
    ).bind(companyId, timestamp, JSON.stringify(skipped)),
  ]);
  return { plans: synced.length, payouts: rows.length, skipped };
}

export async function handleRevenue({
  db,
  request,
  path,
  method,
  company,
  requireWrite,
  requireAdmin,
}: {
  db: Database;
  request: Request;
  path: string;
  method: string;
  company: Pick<Company, "id" | "currency">;
  requireWrite: () => void;
  requireAdmin: () => void;
}): Promise<Response | undefined> {
  const [resource, id] = path.split("/"),
    companyId = company.id;

  if (resource === "plans") {
    requireWrite();
    // Plans from Stripe are changed in Stripe.
    const own = and(
      eq(plans.id, id || ""),
      eq(plans.companyId, companyId),
      eq(plans.source, "manual"),
    );
    if (method === "DELETE" && id) {
      const result = await db.delete(plans).where(own).run();
      if (!result.meta.changes) fail(404, "This plan could not be found.");
      return json({ ok: true });
    }
    if (!(method === "POST" && !id) && !(method === "PUT" && id)) return;
    const input = planInput.parse(await safeBody(request));
    if (id) {
      const result = await db.update(plans).set(input).where(own).run();
      if (!result.meta.changes) fail(404, "This plan could not be found.");
      return json({ ok: true });
    }
    const newId = crypto.randomUUID();
    await db.insert(plans).values({
      ...input,
      id: newId,
      companyId,
      source: "manual",
      currency: company.currency,
      terms: [],
      createdAt: new Date().toISOString(),
    });
    return json({ id: newId }, 201);
  }

  if (path === "tax-reserve" && method === "PUT") {
    requireWrite();
    const { amount, date } = taxReserveInput.parse(await safeBody(request));
    await db
      .update(companies)
      .set({
        taxReserve: amount,
        taxReserveDate: amount === null ? null : date,
      })
      .where(eq(companies.id, companyId));
    return json({ ok: true });
  }
  if (path === "spending-rules" && method === "PUT") {
    requireWrite();
    const spendingRules = spendingRulesInput.parse(await safeBody(request));
    await db
      .update(companies)
      .set({ spendingRules })
      .where(eq(companies.id, companyId));
    return json({ ok: true });
  }

  if (path === "stripe" && method === "PUT") {
    requireAdmin();
    const { key } = stripeKeyInput.parse(await safeBody(request));
    // A key that cannot be read is refused before anything is stored.
    await stripeList(key, "subscriptions", { status: "all" });
    const values = {
      keyCipher: await encryptToken(key, companyId),
      hint: key.slice(-4),
      live: key.startsWith("rk_live_"),
      lastError: "",
    };
    await db
      .insert(stripeConnections)
      .values({ ...values, companyId, createdAt: new Date().toISOString() })
      .onConflictDoUpdate({ target: stripeConnections.companyId, set: values });
    return json({ ok: true }, 201);
  }
  if (path === "stripe" && method === "DELETE") {
    requireAdmin();
    await db.batch([
      db
        .delete(stripeConnections)
        .where(eq(stripeConnections.companyId, companyId)),
      db
        .delete(plans)
        .where(and(eq(plans.companyId, companyId), eq(plans.source, "stripe"))),
      db.delete(payouts).where(eq(payouts.companyId, companyId)),
    ]);
    return json({ ok: true });
  }
  if (path === "stripe/sync" && method === "POST") {
    requireWrite();
    const [connection] = await db
      .select()
      .from(stripeConnections)
      .where(eq(stripeConnections.companyId, companyId));
    if (!connection) fail(404, "Connect Stripe first.");
    try {
      const key = await decryptToken(connection.keyCipher, companyId).catch(
        () =>
          fail(
            400,
            "The saved Stripe key can no longer be read. Add it again.",
          ),
      );
      return json(await syncStripe(db, companyId, key));
    } catch (error) {
      const message =
        error instanceof HttpError
          ? error.message
          : "Stripe data could not be saved.";
      await db
        .update(stripeConnections)
        .set({ lastError: message })
        .where(eq(stripeConnections.companyId, companyId));
      throw error;
    }
  }
}

import { env } from "cloudflare:workers";
import { and, asc, eq, sql } from "drizzle-orm";
import { format } from "date-fns";
import type { database } from "./db";
import {
  balanceChecks,
  bankAccounts,
  companies,
  entries,
  importPresets,
  payouts,
  plannedItems,
  plans,
  recurringBills,
  transactionRules,
} from "./schema";
import { fail, json, safeBody } from "./http";
import {
  accountInput,
  billInput,
  checkInput,
  classifyInput,
  directorLoanInput,
  importInput,
  plannedInput,
  presetInput,
  ruleInput,
} from "../lib/validation";
import { supplierKey, supplierName } from "../lib/classification";
import { repeatFrom } from "../lib/recurring";
import type { EntryInput, OriginalPayment } from "../lib/types";
import { importedTransaction, planImport } from "../lib/import";

type Database = ReturnType<typeof database>;

const IMPORT_BODY_LIMIT = 8_000_000;
/** D1 accepts strings up to 2 MB, so rows are sent in chunks below that. */
const CHUNK_ROWS = 1000;

/** Everything the finance screens need beside the entries themselves. */
export async function cashRecords(db: Database, companyId?: string) {
  if (!companyId)
    return {
      accounts: [],
      checks: [],
      rules: [],
      bills: [],
      planned: [],
      presets: [],
      plans: [],
      payouts: [],
    };
  const [
    accounts,
    checks,
    rules,
    bills,
    planned,
    presets,
    planRows,
    payoutRows,
  ] = await db.batch([
    db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.companyId, companyId))
      .orderBy(asc(bankAccounts.createdAt)),
    db
      .select()
      .from(balanceChecks)
      .where(eq(balanceChecks.companyId, companyId)),
    db
      .select()
      .from(transactionRules)
      .where(eq(transactionRules.companyId, companyId))
      .orderBy(asc(transactionRules.supplier)),
    db
      .select()
      .from(recurringBills)
      .where(eq(recurringBills.companyId, companyId)),
    db.select().from(plannedItems).where(eq(plannedItems.companyId, companyId)),
    db
      .select()
      .from(importPresets)
      .where(eq(importPresets.companyId, companyId))
      .orderBy(asc(importPresets.name)),
    db
      .select()
      .from(plans)
      .where(eq(plans.companyId, companyId))
      .orderBy(asc(plans.customer)),
    db.select().from(payouts).where(eq(payouts.companyId, companyId)),
  ]);
  return {
    accounts,
    checks,
    rules,
    bills,
    planned,
    presets,
    plans: planRows,
    payouts: payoutRows,
  };
}

/**
 * Starts, changes or stops the repeating item behind a transaction. Links the
 * transaction to it and returns the statement, wrapped so that awaiting this
 * function does not run it.
 */
export async function repeatStatement(
  db: Database,
  companyId: string,
  input: EntryInput,
) {
  const { repeat } = input;
  delete input.repeat;
  if (!repeat) return;
  const { id, frequency, endDate } = repeat;
  const own = and(
    eq(recurringBills.id, id ?? ""),
    eq(recurringBills.companyId, companyId),
  );
  const [current] = id ? await db.select().from(recurringBills).where(own) : [];
  if (id && !current) fail(404, "This repeating item could not be found.");
  if (frequency === "none")
    return current
      ? {
          statement: db
            .update(recurringBills)
            .set({ status: "cancelled" })
            .where(own),
        }
      : undefined;
  const now = new Date(),
    schedule = repeatFrom(input.date, frequency, format(now, "yyyy-MM-dd"));
  if (endDate && endDate < schedule.nextDate)
    fail(400, "The last date is before the next payment.");
  if (current)
    return {
      statement: db
        .update(recurringBills)
        .set({
          endDate,
          frequency,
          status: "confirmed",
          ...(frequency === current.frequency ? {} : schedule),
        })
        .where(own),
    };
  const supplier = supplierName(input),
    newId = crypto.randomUUID(),
    original = input.data.original as OriginalPayment | undefined;
  input.data.repeatId = newId;
  return {
    statement: db.insert(recurringBills).values({
      id: newId,
      companyId,
      supplier,
      match: supplierKey(supplier),
      amount: Math.abs(input.amount),
      direction: input.amount > 0 ? "in" : "out",
      frequency,
      ...schedule,
      endDate,
      project: String(input.data.project || "").slice(0, 100),
      importance: "useful",
      scope: input.scope ?? "business",
      foreignCurrency: original?.currency || "",
      status: "confirmed",
      createdAt: now.toISOString(),
    }),
  };
}

/** Loads an account, refusing one that belongs to another company. */
export async function ownAccount(db: Database, companyId: string, id: string) {
  const account = (
    await db
      .select()
      .from(bankAccounts)
      .where(
        and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId)),
      )
  )[0];
  if (!account) fail(404, "This bank account could not be found.");
  return account;
}

const chunks = <T>(items: T[], size = CHUNK_ROWS) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

export async function handleCash({
  db,
  request,
  path,
  method,
  companyId,
  userId,
  requireWrite,
}: {
  db: Database;
  request: Request;
  path: string;
  method: string;
  companyId: string;
  userId: string;
  requireWrite: () => void;
}): Promise<Response | undefined> {
  const [resource, id, action] = path.split("/");
  if (
    ![
      "accounts",
      "import",
      "presets",
      "classify",
      "rules",
      "bills",
      "planned",
      "director-loan",
    ].includes(resource)
  )
    return;
  requireWrite();
  const now = new Date().toISOString(),
    newId = crypto.randomUUID();

  if (resource === "accounts") {
    if (method === "POST" && !id) {
      const input = accountInput.parse(await safeBody(request));
      await db
        .insert(bankAccounts)
        .values({ ...input, id: newId, companyId, createdAt: now });
      return json({ id: newId }, 201);
    }
    if (!id) return;
    const account = await ownAccount(db, companyId, id);
    if (method === "PUT" && !action) {
      const input = accountInput.parse(await safeBody(request));
      const early = await db
        .select({ id: balanceChecks.id })
        .from(balanceChecks)
        .where(
          and(
            eq(balanceChecks.accountId, id),
            sql`${balanceChecks.date} < ${input.openingDate}`,
          ),
        )
        .limit(1);
      if (early.length)
        fail(
          400,
          "The opening date must be on or before your first balance check.",
        );
      await db.update(bankAccounts).set(input).where(eq(bankAccounts.id, id));
      return json({ ok: true });
    }
    if (method === "DELETE" && !action) {
      const used = await db
        .select({ id: entries.id })
        .from(entries)
        .where(eq(entries.accountId, id))
        .limit(1);
      if (used.length)
        fail(400, "Move this account’s transactions before deleting it.");
      await db.delete(bankAccounts).where(eq(bankAccounts.id, id));
      return json({ ok: true });
    }
    if (method === "POST" && action === "checks") {
      const input = checkInput.parse(await safeBody(request));
      if (input.date < account.openingDate)
        fail(400, "Choose a date on or after the account’s opening date.");
      // One day of slack for people ahead of UTC.
      if (Date.parse(input.date) > Date.now() + 86_400_000)
        fail(400, "The bank’s balance cannot be from a future date.");
      await db.insert(balanceChecks).values({
        ...input,
        id: newId,
        companyId,
        accountId: id,
        userId,
        createdAt: now,
      });
      return json({ id: newId }, 201);
    }
    if (method === "POST" && action === "assign") {
      const result = await db
        .update(entries)
        .set({ accountId: id, updatedAt: now })
        .where(
          and(
            eq(entries.companyId, companyId),
            eq(entries.kind, "transaction"),
            sql`${entries.accountId} IS NULL`,
            sql`${entries.date} >= ${account.openingDate}`,
            sql`COALESCE(json_extract(${entries.data}, '$.method'), '') <> 'Cash'`,
          ),
        )
        .run();
      return json({ assigned: result.meta.changes });
    }
    return;
  }

  if (path === "import" && method === "POST") {
    const input = importInput.parse(await safeBody(request, IMPORT_BODY_LIMIT));
    await ownAccount(db, companyId, input.accountId);
    const existing = await db
      .select()
      .from(entries)
      .where(
        and(eq(entries.companyId, companyId), eq(entries.kind, "transaction")),
      );
    const rules = await db
      .select()
      .from(transactionRules)
      .where(eq(transactionRules.companyId, companyId));
    // The browser only previews. The same plan is made again from stored data.
    const plan = planImport(input.rows, existing, input.accountId);
    const decision = (line: number) => input.decisions[String(line)];
    const add = plan.filter(
      (p) =>
        p.status === "new" ||
        (p.status === "review" && !p.blocked && decision(p.row.line) === "add"),
    );
    const same = plan.filter(
      (p) =>
        p.status === "review" &&
        p.match &&
        !p.blocked &&
        decision(p.row.line) === "same",
    );
    const statements = [
      ...chunks(
        add.map((p) => ({
          id: crypto.randomUUID(),
          ...importedTransaction(p, rules, input.filename),
        })),
      ).map((rows) =>
        env.DB.prepare(
          `INSERT INTO entries (id, company_id, kind, title, date, amount, category, status, data, account_id, scope, import_key, created_at, updated_at)
          SELECT json_extract(value, '$.id'), ?1, 'transaction', json_extract(value, '$.title'), json_extract(value, '$.date'), json_extract(value, '$.amount'),
            json_extract(value, '$.category'), 'completed', json_extract(value, '$.data'), ?2, json_extract(value, '$.scope'), json_extract(value, '$.importKey'), ?3, ?3
          FROM json_each(?4) WHERE true ON CONFLICT DO NOTHING`,
        ).bind(companyId, input.accountId, now, JSON.stringify(rows)),
      ),
      // The bank's date is when the money moved, so it replaces the typed one.
      ...chunks(
        same.map((p) => ({
          id: p.match!.id,
          key: p.key,
          date: p.row.date,
          data: importedTransaction(p, rules, input.filename).data,
        })),
      ).map((rows) =>
        env.DB.prepare(
          `UPDATE entries SET account_id = ?1, import_key = json_extract(j.value, '$.key'), date = json_extract(j.value, '$.date'),
            data = json_patch(entries.data, json_object('imported', json_extract(j.value, '$.data.imported'), 'original', json_extract(j.value, '$.data.original'))), updated_at = ?2
          FROM json_each(?3) AS j WHERE entries.id = json_extract(j.value, '$.id') AND entries.company_id = ?4`,
        ).bind(input.accountId, now, JSON.stringify(rows), companyId),
      ),
    ];
    const results = statements.length ? await env.DB.batch(statements) : [];
    const inserts = Math.ceil(add.length / CHUNK_ROWS);
    const added = results
      .slice(0, inserts)
      .reduce((s, r) => s + r.meta.changes, 0);
    return json({
      added,
      matched: same.length,
      duplicates:
        plan.filter((p) => p.status === "duplicate").length +
        add.length -
        added,
      leftOut:
        plan.filter((p) => p.status === "review").length -
        same.length -
        add.filter((p) => p.status === "review").length,
    });
  }

  if (path === "classify" && method === "POST") {
    const { ids, scope, category } = classifyInput.parse(
      await safeBody(request),
    );
    const result = await db
      .update(entries)
      .set({ scope, ...(category ? { category } : {}), updatedAt: now })
      .where(
        and(
          eq(entries.companyId, companyId),
          eq(entries.kind, "transaction"),
          // Invoice payments are business money and stay locked.
          sql`json_extract(${entries.data}, '$.invoiceId') IS NULL`,
          sql`${entries.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
        ),
      )
      .run();
    return json({ updated: result.meta.changes });
  }

  if (path === "rules" && method === "POST") {
    const input = ruleInput.parse(await safeBody(request)),
      match = supplierKey(input.supplier);
    const unclear = (
      await db
        .select()
        .from(entries)
        .where(
          and(
            eq(entries.companyId, companyId),
            eq(entries.kind, "transaction"),
            eq(entries.scope, "unclear"),
          ),
        )
    )
      .filter((e) => supplierKey(supplierName(e)) === match)
      .map((e) => e.id);
    await db.batch([
      db
        .insert(transactionRules)
        .values({ ...input, id: newId, companyId, match, createdAt: now })
        .onConflictDoUpdate({
          target: [transactionRules.companyId, transactionRules.match],
          set: input,
        }),
      db
        .update(entries)
        .set({ scope: input.scope, category: input.category, updatedAt: now })
        .where(
          and(
            eq(entries.companyId, companyId),
            sql`${entries.id} IN (SELECT value FROM json_each(${JSON.stringify(unclear)}))`,
          ),
        ),
    ]);
    return json({ updated: unclear.length }, 201);
  }

  if (path === "presets" && method === "POST") {
    const input = presetInput.parse(await safeBody(request));
    await db
      .insert(importPresets)
      .values({ ...input, id: newId, companyId, createdAt: now })
      .onConflictDoUpdate({
        target: [importPresets.companyId, importPresets.name],
        set: { headers: input.headers, settings: input.settings },
      });
    return json({ ok: true }, 201);
  }

  if (resource === "bills") {
    if (method === "POST" && !id) {
      const input = billInput.parse(await safeBody(request));
      await db.insert(recurringBills).values({
        ...input,
        match: supplierKey(input.supplier),
        id: newId,
        companyId,
        createdAt: now,
      });
      return json({ id: newId }, 201);
    }
    if (method === "PUT" && id) {
      const input = billInput.parse(await safeBody(request));
      const result = await db
        .update(recurringBills)
        .set({ ...input, match: supplierKey(input.supplier) })
        .where(
          and(
            eq(recurringBills.id, id),
            eq(recurringBills.companyId, companyId),
          ),
        )
        .run();
      if (!result.meta.changes) fail(404, "This bill could not be found.");
      return json({ ok: true });
    }
  }

  if (resource === "planned") {
    if (method === "POST" && !id) {
      const input = plannedInput.parse(await safeBody(request));
      await db
        .insert(plannedItems)
        .values({ ...input, id: newId, companyId, createdAt: now });
      return json({ id: newId }, 201);
    }
    if (method === "PUT" && id) {
      const input = plannedInput.parse(await safeBody(request));
      const result = await db
        .update(plannedItems)
        .set(input)
        .where(
          and(eq(plannedItems.id, id), eq(plannedItems.companyId, companyId)),
        )
        .run();
      if (!result.meta.changes) fail(404, "This item could not be found.");
      return json({ ok: true });
    }
  }

  if (path === "director-loan" && method === "PUT") {
    const { opening, date } = directorLoanInput.parse(await safeBody(request));
    if ((opening === null) !== (date === null))
      fail(400, "Enter both the starting balance and its date.");
    await db
      .update(companies)
      .set({ directorLoanOpening: opening, directorLoanDate: date })
      .where(eq(companies.id, companyId));
    return json({ ok: true });
  }

  const removable = {
    rules: transactionRules,
    planned: plannedItems,
    presets: importPresets,
  };
  if (method === "DELETE" && id && resource in removable) {
    const table = removable[resource as keyof typeof removable];
    const result = await db
      .delete(table)
      .where(and(eq(table.id, id), eq(table.companyId, companyId)))
      .run();
    if (!result.meta.changes) fail(404, "This item could not be found.");
    return json({ ok: true });
  }
}

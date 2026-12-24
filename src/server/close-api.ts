import { env } from "cloudflare:workers";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { format } from "date-fns";
import type { database } from "./db";
import {
  apiTokens,
  balanceChecks,
  companies,
  deadlines,
  entries,
  lockedChanges as changeLog,
  monthLocks,
} from "./schema";
import { cashRecords } from "./cash-api";
import { stripeConnection } from "./revenue-api";
import { fail, json, safeBody } from "./http";
import {
  closeSnapshot,
  lockedChanges,
  monthClose,
  monthRange,
  type LockedRecord,
} from "../lib/close";
import { briefMarkdown, cfoBrief } from "../lib/brief";
import { cashView } from "../lib/cash-view";
import {
  deadlineInput,
  monthInput,
  receiptInput,
  tokenInput,
} from "../lib/validation";
import type { FinanceWorkspace, Role } from "../lib/types";

type Database = ReturnType<typeof database>;
type CompanyRow = typeof companies.$inferSelect;
const serverToday = () => format(new Date(), "yyyy-MM-dd");

/** Everything the finance calculations read, for one authorized company. */
export async function financeWorkspace(
  db: Database,
  company: CompanyRow | null,
  role: Role = "viewer",
): Promise<FinanceWorkspace> {
  const id = company?.id;
  if (!company || !id)
    return {
      company: null,
      entries: [],
      ...(await cashRecords(db)),
      stripe: null,
      locks: [],
      changes: [],
      deadlines: [],
      tokens: [],
    };
  const [records, cash, stripe, [locks, changes, dates, tokens]] =
    await Promise.all([
      db
        .select()
        .from(entries)
        .where(eq(entries.companyId, id))
        .orderBy(desc(entries.createdAt)),
      cashRecords(db, id),
      stripeConnection(db, id),
      db.batch([
        db
          .select()
          .from(monthLocks)
          .where(eq(monthLocks.companyId, id))
          .orderBy(desc(monthLocks.month)),
        db
          .select()
          .from(changeLog)
          .where(eq(changeLog.companyId, id))
          .orderBy(desc(changeLog.changedAt))
          .limit(500),
        db
          .select()
          .from(deadlines)
          .where(eq(deadlines.companyId, id))
          .orderBy(asc(deadlines.date)),
        db
          .select({
            id: apiTokens.id,
            name: apiTokens.name,
            hint: apiTokens.hint,
            createdAt: apiTokens.createdAt,
            lastUsedAt: apiTokens.lastUsedAt,
          })
          .from(apiTokens)
          .where(eq(apiTokens.companyId, id))
          .orderBy(asc(apiTokens.createdAt)),
      ]),
    ]);
  return {
    company: { ...company, role },
    entries: records,
    ...cash,
    stripe,
    locks,
    changes,
    deadlines: dates,
    tokens,
  };
}

/** Records a locked month depends on, by month or by id. */
async function lockedRecords(
  db: Database,
  companyId: string,
  months: string[],
  ids: string[] = [],
): Promise<LockedRecord[]> {
  const list = JSON.stringify(ids);
  const [transactions, checks] = await db.batch([
    db
      .select()
      .from(entries)
      .where(
        and(
          eq(entries.companyId, companyId),
          inArray(entries.kind, ["transaction", "invoice"]),
          sql`(substr(${entries.date}, 1, 7) IN (SELECT value FROM json_each(${JSON.stringify(months)})) OR ${entries.id} IN (SELECT value FROM json_each(${list})))`,
        ),
      ),
    db
      .select()
      .from(balanceChecks)
      .where(
        and(
          eq(balanceChecks.companyId, companyId),
          sql`substr(${balanceChecks.date}, 1, 7) IN (SELECT value FROM json_each(${JSON.stringify(months)}))`,
        ),
      ),
  ]);
  return [
    ...transactions.map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      values: {
        amount: e.amount,
        category: e.category,
        scope: e.scope,
        status: e.status,
        accountId: e.accountId,
        vat: e.data.vat ?? null,
        receiptId: e.data.receiptId ?? null,
        noReceipt: e.data.noReceipt ?? null,
        optional: e.data.optional ?? null,
      },
    })),
    ...checks.map((c) => ({
      id: c.id,
      title: "Balance check",
      date: c.date,
      values: { amount: c.balance, accountId: c.accountId },
    })),
  ];
}

/**
 * Call before a change and run the result after it. Comparing the records
 * covers every route, including imports and rules, without each one logging.
 */
export async function watchLockedMonths(
  db: Database,
  companyId: string,
  userName: string,
) {
  const months = (
    await db
      .select({ month: monthLocks.month })
      .from(monthLocks)
      .where(eq(monthLocks.companyId, companyId))
  ).map((l) => l.month);
  if (!months.length) return;
  const before = await lockedRecords(db, companyId, months);
  return async () => {
    const after = await lockedRecords(
      db,
      companyId,
      months,
      before.map((r) => r.id),
    );
    const changes = lockedChanges(before, after, months);
    if (!changes.length) return;
    await env.DB.prepare(
      `INSERT INTO locked_changes (id, company_id, month, record_id, title, action, before, after, user_name, changed_at)
      SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.month'), json_extract(value, '$.recordId'), json_extract(value, '$.title'),
        json_extract(value, '$.action'), json_extract(value, '$.before'), json_extract(value, '$.after'), ?2, ?3 FROM json_each(?4)`,
    )
      .bind(
        companyId,
        userName,
        new Date().toISOString(),
        JSON.stringify(changes.map((c) => ({ ...c, id: crypto.randomUUID() }))),
      )
      .run();
  };
}

export async function hashToken(token: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function handleClose({
  db,
  request,
  path,
  method,
  company,
  user,
  requireWrite,
  requireAdmin,
}: {
  db: Database;
  request: Request;
  path: string;
  method: string;
  company: CompanyRow;
  user: { id: string; name: string };
  requireWrite: () => void;
  requireAdmin: () => void;
}): Promise<Response | undefined> {
  const [resource, id] = path.split("/"),
    companyId = company.id,
    now = new Date().toISOString(),
    newId = crypto.randomUUID();

  if (path === "brief" && method === "GET") {
    const brief = cfoBrief(await financeWorkspace(db, company), serverToday());
    return new URL(request.url).searchParams.get("format") === "markdown"
      ? new Response(briefMarkdown(brief), {
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "Cache-Control": "no-store",
          },
        })
      : json(brief);
  }

  if (resource === "locks" && method === "POST" && id) {
    requireWrite();
    const month = monthInput.parse(id),
      today = serverToday();
    if (monthRange(month).to >= today)
      fail(400, "A month can be locked once it is over.");
    const workspace = await financeWorkspace(db, company);
    if (workspace.locks.some((l) => l.month === month))
      fail(409, "This month is already locked.");
    const { ruleContext } = cashView(workspace, today);
    await db.insert(monthLocks).values({
      id: newId,
      companyId,
      month,
      snapshot: closeSnapshot(monthClose(workspace, month, ruleContext)),
      userName: user.name,
      lockedAt: now,
    });
    return json({ id: newId }, 201);
  }

  const ownDocument = async (documentId: string) => {
    const found = await db
      .select({ id: entries.id })
      .from(entries)
      .where(
        and(
          eq(entries.id, documentId),
          eq(entries.companyId, companyId),
          eq(entries.kind, "document"),
        ),
      );
    if (!found.length) fail(404, "This document could not be found.");
  };

  if (resource === "receipts" && method === "PUT" && id) {
    requireWrite();
    const { documentId, notNeeded } = receiptInput.parse(
      await safeBody(request),
    );
    if (documentId) await ownDocument(documentId);
    const result = await db
      .update(entries)
      .set({
        data: sql`json_set(${entries.data}, '$.receiptId', ${documentId}, '$.noReceipt', json(${notNeeded ? "true" : "false"}))`,
        updatedAt: now,
      })
      .where(
        and(
          eq(entries.id, id),
          eq(entries.companyId, companyId),
          eq(entries.kind, "transaction"),
        ),
      )
      .run();
    if (!result.meta.changes) fail(404, "This transaction could not be found.");
    return json({ ok: true });
  }

  if (resource === "deadlines") {
    requireWrite();
    const own = and(
      eq(deadlines.id, id || ""),
      eq(deadlines.companyId, companyId),
    );
    if (method === "DELETE" && id) {
      const result = await db.delete(deadlines).where(own).run();
      if (!result.meta.changes) fail(404, "This deadline could not be found.");
      return json({ ok: true });
    }
    if (!(method === "POST" && !id) && !(method === "PUT" && id)) return;
    const input = deadlineInput.parse(await safeBody(request));
    if (input.documentId) await ownDocument(input.documentId);
    if (id) {
      const result = await db.update(deadlines).set(input).where(own).run();
      if (!result.meta.changes) fail(404, "This deadline could not be found.");
      return json({ ok: true });
    }
    await db
      .insert(deadlines)
      .values({ ...input, id: newId, companyId, createdAt: now });
    return json({ id: newId }, 201);
  }

  if (resource === "tokens") {
    requireAdmin();
    if (method === "POST" && !id) {
      const { name } = tokenInput.parse(await safeBody(request));
      const token = `evora_${Array.from(
        crypto.getRandomValues(new Uint8Array(32)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("")}`;
      await db.insert(apiTokens).values({
        id: newId,
        companyId,
        userId: user.id,
        name,
        tokenHash: await hashToken(token),
        hint: token.slice(-4),
        createdAt: now,
      });
      // Shown once. Only its hash is kept.
      return json({ token }, 201);
    }
    if (method === "DELETE" && id) {
      const result = await db
        .delete(apiTokens)
        .where(and(eq(apiTokens.id, id), eq(apiTokens.companyId, companyId)))
        .run();
      if (!result.meta.changes) fail(404, "This token could not be found.");
      return json({ ok: true });
    }
  }
}

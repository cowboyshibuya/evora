import { DEMO_COMPANIES, demoCompany } from "../lib/demo";
import { addDays, format } from "date-fns";
import { env } from "cloudflare:workers";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { database } from "./db";
import {
  balanceChecks,
  bankAccounts,
  companies,
  entries,
  memberships,
  plannedItems,
  plans,
  recurringBills,
} from "./schema";

const iso = (date: Date) => format(date, "yyyy-MM-dd");
export async function seedDemo(userId: string) {
  const db = database(),
    now = new Date(),
    timestamp = now.toISOString();
  for (const [index, name] of DEMO_COMPANIES.entries()) {
    const companyId = crypto.randomUUID(),
      demo = demoCompany(index, now),
      { records } = demo;
    await db.batch([
      db
        .insert(companies)
        .values({ id: companyId, ...demo.company, createdAt: timestamp }),
      db
        .insert(memberships)
        .values({ id: crypto.randomUUID(), companyId, userId, role: "owner" }),
    ]);
    for (const [title, folder, description] of [
      [
        "Q3 financial summary.pdf",
        "Finance",
        "Quarterly income and expense summary for the company.",
      ],
      [
        "Studio service agreement.pdf",
        "Contracts",
        "Standard service agreement outlining the scope of work and payment terms.",
      ],
      [
        "Company registration.pdf",
        "Company",
        "Company registration reference and administrative details.",
      ],
    ] as const) {
      const id = crypto.randomUUID(),
        pdf = await PDFDocument.create(),
        page = pdf.addPage([595, 842]),
        font = await pdf.embedFont(StandardFonts.Helvetica);
      page.drawText(name, {
        x: 50,
        y: 770,
        size: 26,
        font,
        color: rgb(0.15, 0.25, 0.2),
      });
      page.drawText(title.replace(".pdf", ""), {
        x: 50,
        y: 710,
        size: 18,
        font,
      });
      page.drawText(description, {
        x: 50,
        y: 670,
        size: 11,
        font,
        maxWidth: 490,
        lineHeight: 18,
      });
      page.drawText("Sample document - Evora demo workspace", {
        x: 50,
        y: 80,
        size: 10,
        font,
      });
      const bytes = await pdf.save(),
        key = `${companyId}/${id}`;
      await env.FILES.put(key, bytes, {
        httpMetadata: { contentType: "application/pdf" },
      });
      records.push({
        kind: "document",
        title,
        date: iso(addDays(now, -3)),
        amount: 0,
        category: folder,
        status: "active",
        data: {
          key,
          size: bytes.length,
          mime: "application/pdf",
          description,
        },
      });
    }
    const accountId = crypto.randomUUID();
    const owned = () => ({
      id: crypto.randomUUID(),
      companyId,
      createdAt: timestamp,
    });
    await db.batch([
      db
        .insert(bankAccounts)
        .values({ ...owned(), ...demo.account, id: accountId }),
      // The first company shows what an unexplained difference looks like.
      db.insert(balanceChecks).values({
        ...owned(),
        accountId,
        date: iso(now),
        balance: demo.balance - (index ? 0 : 3000),
        userId,
      }),
      db
        .insert(plannedItems)
        .values(demo.planned.map((item) => ({ ...owned(), ...item }))),
      db
        .insert(plans)
        .values(demo.plans.map((plan) => ({ ...owned(), ...plan }))),
      ...demo.bills.map((bill) =>
        db.insert(recurringBills).values({ ...owned(), ...bill }),
      ),
    ]);
    // One batch is one round trip; five rows stay under D1's parameter limit.
    const [first, ...rest] = Array.from(
      { length: Math.ceil(records.length / 5) },
      (_, i) =>
        db.insert(entries).values(
          records.slice(i * 5, i * 5 + 5).map((r) => ({
            ...r,
            accountId: r.kind === "transaction" ? accountId : null,
            id: crypto.randomUUID(),
            companyId,
            createdAt: timestamp,
            updatedAt: timestamp,
          })),
        ),
    );
    await db.batch([first, ...rest]);
  }
}

import { test, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

test("company-logo migration preserves existing companies and records", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of ["0001_initial.sql", "0002_invoice_numbers.sql"])
      db.exec(
        readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"),
      );
    db.exec(
      "INSERT INTO companies (id,name,created_at) VALUES ('legacy','Legacy Studio','2026-10-01'); INSERT INTO entries (id,company_id,kind,title,date,data,created_at,updated_at) VALUES ('note','legacy','note','Preserved note','2026-10-01','{}','2026-10-01','2026-10-01');",
    );
    db.exec(
      readFileSync(
        new URL("../migrations/0003_company_logos.sql", import.meta.url),
        "utf8",
      ),
    );
    expect(
      db.prepare("SELECT name,logo_key FROM companies WHERE id='legacy'").get(),
    ).toEqual({ name: "Legacy Studio", logo_key: "" });
    expect(
      db.prepare("SELECT title FROM entries WHERE id='note'").get(),
    ).toEqual({ title: "Preserved note" });
    db.exec(
      "UPDATE companies SET logo_key='legacy/logos/example' WHERE id='legacy'",
    );
    expect(
      db.prepare("SELECT logo_key FROM companies WHERE id='legacy'").get()
        ?.logo_key,
    ).toBe("legacy/logos/example");
  } finally {
    db.close();
  }
});

test("cash migration keeps every existing amount and leaves accounts empty", () => {
  const db = new DatabaseSync(":memory:");
  const run = (name: string) =>
    db.exec(
      readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"),
    );
  try {
    run("0001_initial.sql");
    run("0002_invoice_numbers.sql");
    run("0003_company_logos.sql");
    db.exec(
      "PRAGMA foreign_keys=ON; INSERT INTO companies (id,name,created_at) VALUES ('legacy','Legacy Studio','2026-10-01'); INSERT INTO entries (id,company_id,kind,title,date,amount,data,created_at,updated_at) VALUES ('in','legacy','transaction','Client','2026-10-01',250000,'{\"method\":\"Card\"}','x','x'),('out','legacy','transaction','Rent','2026-10-02',-255000,'{}','x','x');",
    );
    const read = () =>
      db
        .prepare(
          "SELECT id,company_id,kind,title,date,amount,category,status,data FROM entries ORDER BY id",
        )
        .all();
    const before = read();
    run("0004_cash.sql");
    run("0005_revenue.sql");
    run("0006_close.sql");
    run("0007_repeating.sql");
    expect(read()).toEqual(before);
    expect(
      db.prepare("SELECT tax_reserve,spending_rules FROM companies").get(),
    ).toEqual({ tax_reserve: null, spending_rules: null });
    expect(
      db
        .prepare("SELECT DISTINCT scope,account_id,import_key FROM entries")
        .all(),
    ).toEqual([{ scope: "business", account_id: null, import_key: null }]);
    expect(
      db
        .prepare(
          "SELECT director_loan_opening FROM companies WHERE id='legacy'",
        )
        .get(),
    ).toEqual({ director_loan_opening: null });
    // The previous version of the app can still write while this one deploys.
    db.exec(
      "INSERT INTO entries (id,company_id,kind,title,date,data,created_at,updated_at) VALUES ('old','legacy','transaction','Old app','2026-10-03','{}','x','x')",
    );
  } finally {
    db.close();
  }
});

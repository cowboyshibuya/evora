import { useState } from "react";
import type { Explanation } from "@/lib/cash-view";
import { cn, money, shortDate } from "@/lib/utils";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Dialog } from "./ui/dialog";

const PAGE = 50;

/** A number that opens to show its formula and the transactions behind it. */
export function Figure({
  amount,
  currency,
  explanation,
  className,
}: {
  amount: number | null;
  currency?: string;
  explanation: Explanation;
  className?: string;
}) {
  const [open, setOpen] = useState(false),
    [shown, setShown] = useState(PAGE);
  const { title, basis, formula, lines, note } = explanation,
    transactions = explanation.transactions || [];
  const value = amount === null ? "Not enough data" : money(amount, currency);
  return (
    <>
      <button
        type="button"
        className={cn("figure", amount === null && "figure-missing", className)}
        aria-label={`${title}: ${value}. Show how it is calculated`}
        onClick={() => setOpen(true)}
      >
        {value}
      </button>
      {open && (
        <Dialog open onOpenChange={setOpen} title={title} description={formula}>
          <div className="dialog-body figure-details">
            <p>
              <span className="category-badge">
                {basis === "fact" ? "Fact" : "Estimate"}
              </span>
              {formula}
            </p>
            {lines.map((line, i) => (
              <div className="statement-row" key={i}>
                <span>
                  {line.label}
                  {line.note && <small>{line.note}</small>}
                </span>
                <strong>{money(line.amount, currency)}</strong>
              </div>
            ))}
            <div className="statement-total">
              <span>{title}</span>
              <strong>{value}</strong>
            </div>
            {note && <p className="field-hint">{note}</p>}
            {transactions.length > 0 && (
              <>
                <h3>
                  {transactions.length}{" "}
                  {transactions.length === 1 ? "record" : "records"} behind this
                </h3>
                <DataTable
                  rows={[...transactions]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .slice(0, shown)}
                  rowKey={(e) => e.id}
                  columns={[
                    {
                      id: "date",
                      header: "Date",
                      cell: (e) => shortDate(e.date),
                    },
                    {
                      id: "title",
                      header: "Description",
                      cell: (e) => e.title,
                    },
                    {
                      id: "amount",
                      header: "Amount",
                      cell: (e) => money(e.amount, currency),
                      align: "right",
                      cellClassName: "right",
                    },
                  ]}
                />
                {transactions.length > shown && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShown(shown + PAGE)}
                  >
                    Show more
                  </Button>
                )}
              </>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

import { useState } from "react";
import { CreditCard, Loader2, Plus, RefreshCw, Users } from "lucide-react";
import { longDate, type Explanation } from "@/lib/cash-view";
import { minorToInput, parseTyped } from "@/lib/money";
import { canManageCompany } from "@/lib/permissions";
import { isActive, monthlyAmount, priceOn } from "@/lib/revenue";
import type { Payout, Plan } from "@/lib/types";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { Figure } from "./figure";
import { FormDialog } from "./form-dialog";
import { SummaryStrip } from "./summary-strip";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

const PERIODS = [
  { value: "1", label: "Every month" },
  { value: "3", label: "Every 3 months" },
  { value: "6", label: "Every 6 months" },
  { value: "12", label: "Every year" },
];
const periodLabel = (months: number) =>
  PERIODS.find((p) => p.value === String(months))?.label.toLowerCase() ??
  `every ${months} months`;
const PAYOUTS_SHOWN = 12;

export function Revenue() {
  const { workspace, canEdit } = useWorkspace(),
    { revenue, movement, explain, free, payoutMatches } = useCash(),
    { plans, payouts } = workspace,
    currency = workspace.company?.currency,
    date = today(),
    [editing, setEditing] = useState<Partial<Plan> | null>(null),
    [shown, setShown] = useState(PAYOUTS_SHOWN);
  const unknown = !plans.length;
  const { largest } = revenue;
  const recent = [...payouts].sort((a, b) =>
    b.arrivalDate.localeCompare(a.arrivalDate),
  );
  return (
    <>
      <PageHeader
        title="Recurring revenue"
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            Add plan
          </Button>
        }
      />
      <SummaryStrip
        columns="four"
        currency={currency}
        items={[
          {
            label: "Monthly recurring revenue",
            amount: unknown ? null : revenue.amount,
            explanation: explain.mrr,
          },
          {
            label: "Average price a month",
            amount: revenue.average,
            explanation: explain.average,
          },
          {
            label: "Largest customer a month",
            amount: largest?.amount ?? null,
            explanation: explain.largest,
          },
          {
            label: "Paid for, still owed as service",
            amount: unknown ? null : free.prepaid.amount,
            explanation: explain.prepaid,
          },
        ]}
      />
      {!unknown && (
        <p className="page-note">
          {revenue.customers} paying{" "}
          {revenue.customers === 1 ? "customer" : "customers"}.
          {largest && revenue.customers > 1
            ? ` ${largest.customer} brings in ${largest.percent}% of recurring revenue.`
            : ""}
          {revenue.late.length
            ? ` The last payment failed for ${revenue.late.map((p) => p.customer).join(", ")}. They still count until the plan ends.`
            : ""}
          {revenue.otherCurrency.length
            ? ` ${revenue.otherCurrency.length} plans in another currency are not counted.`
            : ""}
        </p>
      )}
      <section
        className="panel full-table-panel cash-section"
        aria-label="Changes by month"
      >
        <PanelHeading title="Changes by month" />
        {unknown ? (
          <Empty
            icon={<Users size={24} />}
            title="Not enough data"
            description="Connect Stripe or add your customers’ plans to see whether recurring revenue is growing."
          />
        ) : (
          <DataTable
            rows={movement}
            rowKey={(m) => m.month}
            columns={[
              {
                id: "month",
                header: "Month",
                cell: (m) =>
                  shortDate(`${m.month}-01`, "MMM yyyy") +
                  (m.month === date.slice(0, 7) ? " so far" : ""),
              },
              ...(
                [
                  ["start", "Start"],
                  ["new", "New"],
                  ["upgraded", "Upgraded"],
                  ["downgraded", "Downgraded"],
                  ["lost", "Lost"],
                ] as const
              ).map(([key, header]) => ({
                id: key,
                header,
                cell: (m: (typeof movement)[number]) => money(m[key], currency),
                align: "right" as const,
                cellClassName: "right",
              })),
              {
                id: "end",
                header: "End",
                cell: (m) => (
                  <Figure
                    amount={m.end}
                    currency={currency}
                    explanation={{
                      title: `Recurring revenue, ${shortDate(`${m.month}-01`, "MMMM yyyy")}`,
                      basis: "estimate",
                      formula: "Start + new + upgraded − downgraded − lost.",
                      lines: [
                        { label: "Start", amount: m.start },
                        ...m.changes.map((c) => ({
                          label: c.customer,
                          amount: c.change,
                          note: c.type,
                        })),
                      ],
                    }}
                  />
                ),
                align: "right",
                cellClassName: "right",
              },
            ]}
          />
        )}
      </section>
      <StripePanel />
      <section
        className="panel full-table-panel cash-section"
        aria-label="Plans"
      >
        <PanelHeading title="Plans" />
        {unknown ? (
          <Empty
            icon={<Users size={24} />}
            title="No plans"
            description="A plan is what one customer pays regularly."
          />
        ) : (
          <DataTable
            rows={plans}
            rowKey={(p) => p.id}
            columns={[
              {
                id: "customer",
                header: "Customer",
                cell: (p) => (
                  <span className="cell-stack">
                    {p.source === "manual" && canEdit ? (
                      <button
                        className="text-link"
                        onClick={() => setEditing(p)}
                      >
                        {p.customer}
                      </button>
                    ) : (
                      p.customer
                    )}
                    <small>
                      {p.source === "stripe" ? "From Stripe" : "Added by hand"}
                    </small>
                  </span>
                ),
              },
              {
                id: "status",
                header: "Status",
                cell: (p) =>
                  isActive(p, date)
                    ? p.late
                      ? "Payment failed"
                      : p.endDate
                        ? `Ends ${shortDate(p.endDate)}`
                        : "Active"
                    : p.startDate > date
                      ? `Starts ${shortDate(p.startDate)}`
                      : `Ended ${shortDate(p.endDate!)}`,
              },
              {
                id: "price",
                header: "Price",
                cell: (p) => {
                  const price = priceOn(p, date);
                  return `${money(price.amount, p.currency)} ${periodLabel(price.months)}`;
                },
                align: "right",
                cellClassName: "right",
              },
              {
                id: "monthly",
                header: "A month",
                cell: (p) => money(monthlyAmount(p, date), p.currency),
                align: "right",
                cellClassName: "right",
              },
            ]}
          />
        )}
      </section>
      {payouts.length > 0 && (
        <section
          className="panel full-table-panel cash-section"
          aria-label="Stripe payouts"
        >
          <PanelHeading title="Stripe payouts" />
          <p className="panel-note">
            A payout is customer payments minus fees. Income counts the bank
            transaction only, so a payout is never counted twice.
          </p>
          <DataTable
            rows={recent.slice(0, shown)}
            rowKey={(p) => p.id}
            columns={[
              {
                id: "date",
                header: "Arrives",
                cell: (p) => shortDate(p.arrivalDate),
              },
              {
                id: "bank",
                header: "In the bank",
                cell: (p) => {
                  const match = payoutMatches.get(p.id);
                  return match
                    ? `Yes, ${shortDate(match.date)}`
                    : p.status === "paid"
                      ? "Not found. Import a newer statement."
                      : p.status === "failed" || p.status === "canceled"
                        ? `No, it ${p.status === "failed" ? "failed" : "was cancelled"}`
                        : "On its way";
                },
              },
              {
                id: "fees",
                header: "Fees",
                cell: (p) =>
                  p.fees === null ? "Unknown" : money(p.fees, p.currency),
                align: "right",
                cellClassName: "right",
              },
              {
                id: "amount",
                header: "Payout",
                cell: (p) => (
                  <Figure
                    amount={p.amount}
                    currency={p.currency}
                    explanation={payoutExplanation(p)}
                  />
                ),
                align: "right",
                cellClassName: "right",
              },
            ]}
          />
          {recent.length > shown && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShown(shown + PAYOUTS_SHOWN)}
            >
              Show more
            </Button>
          )}
        </section>
      )}
      {editing && <PlanForm plan={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const payoutExplanation = (p: Payout): Explanation => ({
  title: "Stripe payout",
  basis: "fact",
  formula: "Customer payments − refunds − Stripe fees + other movements.",
  lines:
    p.gross === null
      ? []
      : [
          { label: "Customer payments", amount: p.gross },
          { label: "Refunds", amount: -p.refunds! },
          { label: "Stripe fees", amount: -p.fees! },
          { label: "Other movements", amount: p.other! },
        ],
  note:
    p.gross === null
      ? "Stripe has not been asked what this payout contains yet. Refresh from Stripe to read more of them."
      : undefined,
});

function StripePanel() {
  const { workspace, canEdit } = useWorkspace(),
    { stripe, company } = workspace,
    send = useCompanyApi(),
    admin = canManageCompany(company?.role),
    [connecting, setConnecting] = useState(false),
    [busy, setBusy] = useState(false);
  const sync = async () => {
    setBusy(true);
    await send(
      "POST",
      "stripe/sync",
      undefined,
      (r: { plans: number; payouts: number }) =>
        `Read ${r.plans} plans and ${r.payouts} payouts from Stripe.`,
    ).catch(showError);
    setBusy(false);
  };
  return (
    <section
      className="panel full-table-panel cash-section"
      aria-label="Stripe"
    >
      <PanelHeading title="Stripe" />
      <div className="classify-row">
        <div>
          <strong>
            {stripe
              ? `Connected${stripe.live ? "" : " in test mode"}, key ending ${stripe.hint}`
              : "Not connected"}
          </strong>
          <small>
            {stripe
              ? stripe.lastSyncedAt
                ? `Last read on ${longDate(stripe.lastSyncedAt.slice(0, 10))}. It updates when you refresh.`
                : "Nothing has been read yet."
              : "Evora only reads plans, invoices, fees and payouts. It cannot move money."}
          </small>
          {stripe?.lastError && (
            <small className="danger" role="alert">
              The last refresh failed: {stripe.lastError}
            </small>
          )}
          {stripe && stripe.skipped.length > 0 && (
            <small>
              Not counted, because the price has no fixed monthly amount:{" "}
              {stripe.skipped.join(", ")}.
            </small>
          )}
        </div>
        <div className="classify-actions">
          {stripe ? (
            <>
              <Button size="sm" disabled={!canEdit || busy} onClick={sync}>
                {busy ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                Refresh
              </Button>
              {admin && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Disconnect Stripe? This removes the key, and the plans and payouts read from Stripe. Bank transactions stay.",
                      )
                    )
                      send(
                        "DELETE",
                        "stripe",
                        undefined,
                        "Stripe is disconnected.",
                      ).catch(showError);
                  }}
                >
                  Disconnect
                </Button>
              )}
            </>
          ) : (
            <Button
              size="sm"
              disabled={!admin}
              onClick={() => setConnecting(true)}
            >
              <CreditCard size={14} />
              Connect Stripe
            </Button>
          )}
        </div>
      </div>
      {connecting && (
        <StripeForm onClose={() => setConnecting(false)} onConnected={sync} />
      )}
    </section>
  );
}

function StripeForm({
  onClose,
  onConnected,
}: {
  onClose: () => void;
  onConnected: () => void;
}) {
  const send = useCompanyApi(),
    [key, setKey] = useState("");
  return (
    <FormDialog
      title="Connect Stripe"
      submitLabel="Connect"
      onClose={onClose}
      onSubmit={async () => {
        await send("PUT", "stripe", { key });
        onConnected();
      }}
    >
      <p>
        In Stripe, open Developers, API keys, and create a restricted key. Set
        these to Read and leave everything else at None: Customers,
        Subscriptions, Invoices, Charges and Refunds, Payouts, Balance
        transactions.
      </p>
      <Field
        label="Restricted key"
        hint="It is stored encrypted and never shown again."
      >
        <Input
          required
          type="password"
          autoComplete="off"
          placeholder="rk_live_…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function PlanForm({
  plan,
  onClose,
}: {
  plan: Partial<Plan>;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    last = plan.prices?.at(-1);
  const [customer, setCustomer] = useState(plan.customer || ""),
    [amount, setAmount] = useState(
      last ? minorToInput(last.amount, currency) : "",
    ),
    [months, setMonths] = useState(String(last?.months ?? 1)),
    [startDate, setStartDate] = useState(plan.startDate || today()),
    [changeDate, setChangeDate] = useState(today()),
    [endDate, setEndDate] = useState(plan.endDate || "");
  let changed = Number(months) !== last?.months;
  try {
    changed ||= parseTyped(amount, currency) !== last?.amount;
  } catch {
    // Reported when the form is submitted.
  }
  const newPrice = Boolean(plan.id) && changed;
  const values = () => {
    const price = {
      amount: parseTyped(amount, currency),
      months: Number(months),
    };
    const old = plan.prices || [];
    return {
      customer,
      startDate,
      endDate: endDate || null,
      prices: !old.length
        ? [{ from: startDate, ...price }]
        : [
            { ...old[0], from: startDate },
            ...old.slice(1),
            { from: changeDate, ...price },
          ].filter((p, i, all) =>
            // Without a change nothing is added; a same-day change replaces.
            i === old.length
              ? newPrice
              : !newPrice || p.from < all.at(-1)!.from,
          ),
    };
  };
  return (
    <FormDialog
      title={plan.id ? "Edit plan" : "Add plan"}
      submitLabel="Save plan"
      onClose={onClose}
      onSubmit={() =>
        send(
          plan.id ? "PUT" : "POST",
          plan.id ? `plans/${plan.id}` : "plans",
          values(),
          "Plan saved.",
        )
      }
    >
      <Field label="Customer">
        <Input
          required
          maxLength={240}
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label={`Price before tax (${currency})`}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Paid">
          <Select
            label="Paid"
            value={months}
            onValueChange={setMonths}
            options={
              PERIODS.some((p) => p.value === months)
                ? PERIODS
                : [
                    ...PERIODS,
                    { value: months, label: `Every ${months} months` },
                  ]
            }
          />
        </Field>
      </div>
      {newPrice && (
        <Field
          label="New price from"
          hint="Earlier months keep the old price, so the change shows as an upgrade or downgrade."
        >
          <Input
            required
            type="date"
            value={changeDate}
            onChange={(e) => setChangeDate(e.target.value)}
          />
        </Field>
      )}
      <div className="form-grid">
        <Field label="Started">
          <Input
            required
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </Field>
        <Field label="Ends" hint="Leave empty while the plan continues.">
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
      </div>
      {plan.id && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (
              window.confirm(
                "Delete this plan and its history? To record a customer leaving, enter an end date instead.",
              )
            )
              send(
                "DELETE",
                `plans/${plan.id}`,
                undefined,
                "Plan deleted.",
              ).then(onClose, showError);
          }}
        >
          Delete plan
        </Button>
      )}
    </FormDialog>
  );
}

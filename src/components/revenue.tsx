import { t, useI18n, plural } from "@/lib/i18n/react";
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
  t(
    PERIODS.find((p) => p.value === String(months))?.label ??
      "Every {months} months",
    { months },
  ).toLowerCase();
const PAYOUTS_SHOWN = 12;

export function Revenue() {
  useI18n();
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
        title={t("Recurring revenue")}
        actions={
          <Button disabled={!canEdit} onClick={() => setEditing({})}>
            <Plus size={16} />
            {t("Add plan")}
          </Button>
        }
      />
      <SummaryStrip
        columns="four"
        currency={currency}
        items={[
          {
            label: t("Monthly recurring revenue"),
            amount: unknown ? null : revenue.amount,
            explanation: explain.mrr,
          },
          {
            label: t("Average price a month"),
            amount: revenue.average,
            explanation: explain.average,
          },
          {
            label: t("Largest customer a month"),
            amount: largest?.amount ?? null,
            explanation: explain.largest,
          },
          {
            label: t("Paid for, still owed as service"),
            amount: unknown ? null : free.prepaid.amount,
            explanation: explain.prepaid,
          },
        ]}
      />
      {!unknown && (
        <p className="page-note">
          {plural(
            revenue.customers,
            "{count} paying customer.",
            "{count} paying customers.",
          )}
          {largest && revenue.customers > 1
            ? " " +
              t("{customer} brings in {percent}% of recurring revenue.", {
                customer: largest.customer,
                percent: largest.percent,
              })
            : ""}
          {revenue.late.length
            ? " " +
              t(
                "The last payment failed for {value}. They still count until the plan ends.",
                { value: revenue.late.map((p) => p.customer).join(", ") },
              )
            : ""}
          {revenue.otherCurrency.length
            ? " " +
              plural(
                revenue.otherCurrency.length,
                "{count} plan in another currency is not counted.",
                "{count} plans in another currency are not counted.",
              )
            : ""}
        </p>
      )}
      <section
        className="panel full-table-panel cash-section"
        aria-label={t("Changes by month")}
      >
        <PanelHeading title={t("Changes by month")} />
        {unknown ? (
          <Empty
            icon={<Users size={24} />}
            title={t("Not enough data")}
            description={t(
              "Connect Stripe or add your customers’ plans to see whether recurring revenue is growing.",
            )}
          />
        ) : (
          <DataTable
            rows={movement}
            rowKey={(m) => m.month}
            columns={[
              {
                id: "month",
                header: t("Month"),
                cell: (m) =>
                  m.month === date.slice(0, 7)
                    ? t("{month} so far", {
                        month: shortDate(`${m.month}-01`, "MMM yyyy"),
                      })
                    : shortDate(`${m.month}-01`, "MMM yyyy"),
              },
              ...(
                [
                  ["start", t("Start")],
                  ["new", t("New")],
                  ["upgraded", t("Upgraded")],
                  ["downgraded", t("Downgraded")],
                  ["lost", t("Lost")],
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
                header: t("End"),
                cell: (m) => (
                  <Figure
                    amount={m.end}
                    currency={currency}
                    explanation={{
                      title: t("Recurring revenue, {date}", {
                        date: shortDate(`${m.month}-01`, "MMMM yyyy"),
                      }),
                      basis: "estimate",
                      formula: t("Start + new + upgraded − downgraded − lost."),
                      lines: [
                        { label: t("Start"), amount: m.start },
                        ...m.changes.map((c) => ({
                          label: c.customer,
                          amount: c.change,
                          note: t(c.type),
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
        aria-label={t("Plans")}
      >
        <PanelHeading title={t("Plans")} />
        {unknown ? (
          <Empty
            icon={<Users size={24} />}
            title={t("No plans")}
            description={t("A plan is what one customer pays regularly.")}
          />
        ) : (
          <DataTable
            rows={plans}
            rowKey={(p) => p.id}
            columns={[
              {
                id: "customer",
                header: t("Customer"),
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
                      {p.source === "stripe"
                        ? t("From Stripe")
                        : t("Added by hand")}
                    </small>
                  </span>
                ),
              },
              {
                id: "status",
                header: t("Status"),
                cell: (p) =>
                  isActive(p, date)
                    ? p.late
                      ? t("Payment failed")
                      : p.endDate
                        ? t("Ends {date}", { date: shortDate(p.endDate) })
                        : t("Active")
                    : p.startDate > date
                      ? t("Starts {date}", { date: shortDate(p.startDate) })
                      : t("Ended {date}", { date: shortDate(p.endDate!) }),
              },
              {
                id: "price",
                header: t("Price"),
                cell: (p) => {
                  const price = priceOn(p, date);
                  return `${money(price.amount, p.currency)} ${periodLabel(price.months)}`;
                },
                align: "right",
                cellClassName: "right",
              },
              {
                id: "monthly",
                header: t("A month"),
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
          aria-label={t("Stripe payouts")}
        >
          <PanelHeading title={t("Stripe payouts")} />
          <p className="panel-note">
            {t(
              "A payout is customer payments minus fees. Income counts the bank transaction only, so a payout is never counted twice.",
            )}
          </p>
          <DataTable
            rows={recent.slice(0, shown)}
            rowKey={(p) => p.id}
            columns={[
              {
                id: "date",
                header: t("Arrives"),
                cell: (p) => shortDate(p.arrivalDate),
              },
              {
                id: "bank",
                header: t("In the bank"),
                cell: (p) => {
                  const match = payoutMatches.get(p.id);
                  return match
                    ? t("Yes, {date}", { date: shortDate(match.date) })
                    : p.status === "paid"
                      ? t("Not found. Import a newer statement.")
                      : p.status === "failed" || p.status === "canceled"
                        ? p.status === "failed"
                          ? t("No, it failed")
                          : t("No, it was cancelled")
                        : t("On its way");
                },
              },
              {
                id: "fees",
                header: t("Fees"),
                cell: (p) =>
                  p.fees === null ? t("Unknown") : money(p.fees, p.currency),
                align: "right",
                cellClassName: "right",
              },
              {
                id: "amount",
                header: t("Payout"),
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
              {t("Show more")}
            </Button>
          )}
        </section>
      )}
      {editing && <PlanForm plan={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const payoutExplanation = (p: Payout): Explanation => ({
  title: t("Stripe payout"),
  basis: "fact",
  formula: t("Customer payments − refunds − Stripe fees + other movements."),
  lines:
    p.gross === null
      ? []
      : [
          { label: t("Customer payments"), amount: p.gross },
          { label: t("Refunds"), amount: -p.refunds! },
          { label: t("Stripe fees"), amount: -p.fees! },
          { label: t("Other movements"), amount: p.other! },
        ],
  note:
    p.gross === null
      ? t(
          "Stripe has not been asked what this payout contains yet. Refresh from Stripe to read more of them.",
        )
      : undefined,
});

function StripePanel() {
  useI18n();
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
        t("Read {plans} plans and {payouts} payouts from Stripe.", {
          plans: r.plans,
          payouts: r.payouts,
        }),
    ).catch(showError);
    setBusy(false);
  };
  return (
    <section
      className="panel full-table-panel cash-section"
      aria-label={t("Stripe")}
    >
      <PanelHeading title={t("Stripe")} />
      <div className="classify-row">
        <div>
          <strong>
            {stripe
              ? stripe.live
                ? t("Connected, key ending {hint}", { hint: stripe.hint })
                : t("Connected in test mode, key ending {hint}", {
                    hint: stripe.hint,
                  })
              : t("Not connected")}
          </strong>
          <small>
            {stripe
              ? stripe.lastSyncedAt
                ? t("Last read on {date}. It updates when you refresh.", {
                    date: longDate(stripe.lastSyncedAt.slice(0, 10)),
                  })
                : t("Nothing has been read yet.")
              : t(
                  "Evora only reads plans, invoices, fees and payouts. It cannot move money.",
                )}
          </small>
          {stripe?.lastError && (
            <small className="danger" role="alert">
              {t("The last refresh failed: {lastError}", {
                lastError: t(stripe.lastError),
              })}
            </small>
          )}
          {stripe && stripe.skipped.length > 0 && (
            <small>
              {t(
                "Not counted, because the price has no fixed monthly amount: {value}.",
                { value: stripe.skipped.join(", ") },
              )}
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
                {t("Refresh")}
              </Button>
              {admin && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        t(
                          "Disconnect Stripe? This removes the key, and the plans and payouts read from Stripe. Bank transactions stay.",
                        ),
                      )
                    )
                      send(
                        "DELETE",
                        "stripe",
                        undefined,
                        t("Stripe is disconnected."),
                      ).catch(showError);
                  }}
                >
                  {t("Disconnect")}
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
              {t("Connect Stripe")}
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
  useI18n();
  const send = useCompanyApi(),
    [key, setKey] = useState("");
  return (
    <FormDialog
      title={t("Connect Stripe")}
      submitLabel={t("Connect")}
      onClose={onClose}
      onSubmit={async () => {
        await send("PUT", "stripe", { key });
        onConnected();
      }}
    >
      <p>
        {t(
          "In Stripe, open Developers, API keys, and create a restricted key. Set these to Read and leave everything else at None: Customers, Subscriptions, Invoices, Charges and Refunds, Payouts, Balance transactions.",
        )}
      </p>
      <Field
        label={t("Restricted key")}
        hint={t("It is stored encrypted and never shown again.")}
      >
        <Input
          required
          type="password"
          autoComplete="off"
          placeholder={t("rk_live_…")}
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
  useI18n();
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
      title={plan.id ? t("Edit plan") : t("Add plan")}
      submitLabel={t("Save plan")}
      onClose={onClose}
      onSubmit={() =>
        send(
          plan.id ? "PUT" : "POST",
          plan.id ? `plans/${plan.id}` : "plans",
          values(),
          t("Plan saved."),
        )
      }
    >
      <Field label={t("Customer")}>
        <Input
          required
          maxLength={240}
          value={customer}
          onChange={(e) => setCustomer(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label={t("Price before tax ({currency})", { currency })}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label={t("Paid")}>
          <Select
            label={t("Paid")}
            value={months}
            onValueChange={setMonths}
            options={
              PERIODS.some((p) => p.value === months)
                ? PERIODS
                : [
                    ...PERIODS,
                    {
                      value: months,
                      label: t("Every {months} months", { months }),
                    },
                  ]
            }
          />
        </Field>
      </div>
      {newPrice && (
        <Field
          label={t("New price from")}
          hint={t(
            "Earlier months keep the old price, so the change shows as an upgrade or downgrade.",
          )}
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
        <Field label={t("Started")}>
          <Input
            required
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </Field>
        <Field
          label={t("Ends")}
          hint={t("Leave empty while the plan continues.")}
        >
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
                t(
                  "Delete this plan and its history? To record a customer leaving, enter an end date instead.",
                ),
              )
            )
              send(
                "DELETE",
                `plans/${plan.id}`,
                undefined,
                t("Plan deleted."),
              ).then(onClose, showError);
          }}
        >
          {t("Delete plan")}
        </Button>
      )}
    </FormDialog>
  );
}

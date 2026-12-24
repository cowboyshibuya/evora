import { useState } from "react";
import { startOfMonth, format, parseISO } from "date-fns";
import { longDate } from "@/lib/cash-view";
import { minorToInput, parseTyped } from "@/lib/money";
import {
  brokenRules,
  canAfford,
  RULE_TEXT,
  spendingRules,
  type Affordability,
  type Purchase,
  type RuleKind,
  type SpendingRules,
} from "@/lib/spending";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { useCompanyApi } from "@/hooks/use-company-api";
import { PageHeader, PanelHeading } from "./common";
import { Figure } from "./figure";
import { FormDialog } from "./form-dialog";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

export function Spending() {
  const { workspace, canEdit, openEntry } = useWorkspace(),
    { free, explain, ruleContext } = useCash(),
    { company } = workspace,
    currency = company?.currency,
    rules = spendingRules(company),
    [form, setForm] = useState<"tax" | "rules" | null>(null);
  const date = today(),
    broken = brokenRules(
      ruleContext,
      format(startOfMonth(parseISO(date)), "yyyy-MM-dd"),
      date,
    );
  return (
    <>
      <PageHeader title="Spending" />
      <div className="cash-grid">
        <AffordPanel />
        <section className="panel" aria-label="Free to spend">
          <PanelHeading title="Free to spend" />
          <div className="statement-body">
            <div className="statement-row">
              <span>Cash in the bank</span>
              <strong>
                <Figure
                  amount={explain.free.lines[0]?.amount ?? null}
                  currency={currency}
                  explanation={explain.cash}
                />
              </strong>
            </div>
            <div className="statement-row">
              <span>
                Money you’ve been paid for work you still owe
                <small>Deferred revenue</small>
              </span>
              <strong>
                <Figure
                  amount={workspace.plans.length ? -free.prepaid.amount : null}
                  currency={currency}
                  explanation={explain.prepaid}
                />
              </strong>
            </div>
            <div className="statement-row">
              <span>Set aside for yearly bills</span>
              <strong>{money(-free.reserved, currency)}</strong>
            </div>
            <div className="statement-row">
              <span>
                Tax set aside
                <small>
                  {company?.taxReserveDate
                    ? `Entered on ${longDate(company.taxReserveDate)}`
                    : "Your accountant can tell you how much"}
                </small>
              </span>
              <strong>
                {free.tax === null
                  ? "Not enough data"
                  : money(-free.tax, currency)}
              </strong>
            </div>
            <div className="statement-total">
              <span>Free to spend</span>
              <strong>
                <Figure
                  amount={free.amount}
                  currency={currency}
                  explanation={explain.free}
                />
              </strong>
            </div>
            {canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setForm("tax")}
              >
                {free.tax === null ? "Enter tax set aside" : "Change tax"}
              </Button>
            )}
          </div>
        </section>
      </div>
      <section className="panel cash-section" aria-label="Spending rules">
        <PanelHeading
          title="Spending rules"
          action={
            canEdit && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setForm("rules")}
              >
                Edit rules
              </Button>
            )
          }
        />
        <p className="panel-note">
          Rules warn you and keep a record. They never stop a payment.
        </p>
        {(Object.keys(RULE_TEXT) as RuleKind[]).map((kind) => {
          const found = broken.filter((b) => b.rule === kind);
          return (
            <div className="classify-row" key={kind}>
              <div>
                <strong>{RULE_TEXT[kind](rules, currency || "EUR")}</strong>
                <small>
                  {!rules[kind].on
                    ? "Off"
                    : found.length
                      ? `Broken ${found.length} ${found.length === 1 ? "time" : "times"} this month`
                      : "Not broken this month, as far as these records show"}
                </small>
                {found.map((b) => (
                  <small key={b.entry.id}>
                    <button
                      className="text-link"
                      onClick={() => openEntry(b.entry)}
                    >
                      {b.entry.title}, {money(-b.entry.amount, currency)} on{" "}
                      {shortDate(b.entry.date)}
                    </button>{" "}
                    {b.reason}
                  </small>
                ))}
              </div>
            </div>
          );
        })}
      </section>
      {form === "tax" && <TaxForm onClose={() => setForm(null)} />}
      {form === "rules" && <RulesForm onClose={() => setForm(null)} />}
    </>
  );
}

const ANSWERS: Record<Affordability["answer"], string> = {
  yes: "Yes",
  wait: "Wait",
  no: "No",
};

function AffordPanel() {
  const { workspace } = useWorkspace(),
    { free, forecast, position, ruleContext, explain } = useCash(),
    currency = workspace.company?.currency || "EUR";
  const [amount, setAmount] = useState(""),
    [repeats, setRepeats] = useState<Purchase["repeats"]>("once"),
    [kind, setKind] = useState<Purchase["kind"]>("optional"),
    [error, setError] = useState(""),
    [asked, setAsked] = useState<Purchase | null>(null);
  const ready = free.amount !== null && forecast;
  const result =
    asked && ready
      ? canAfford(asked, {
          free: free.amount!,
          confirmed: position.confirmed!,
          forecast,
          today: today(),
          context: ruleContext,
        })
      : null;
  return (
    <section className="panel" aria-label="Can I afford this?">
      <PanelHeading title="Can I afford this?" />
      {!ready ? (
        <p className="panel-note">Not enough data. {explain.cash.note}</p>
      ) : (
        <form
          className="statement-body stacked-form"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const value = parseTyped(amount, currency);
              if (value <= 0) throw new Error("Enter an amount above zero.");
              setError("");
              setAsked({ amount: value, repeats, kind });
            } catch (error) {
              setAsked(null);
              setError((error as Error).message);
            }
          }}
        >
          <div className="form-grid">
            <Field label={`Price (${currency})`}>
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
                value={repeats}
                onValueChange={(v) => setRepeats(v as Purchase["repeats"])}
                options={[
                  { value: "once", label: "Once" },
                  { value: "monthly", label: "Every month" },
                  { value: "yearly", label: "Every year" },
                ]}
              />
            </Field>
          </div>
          <Field label="What is it?">
            <Select
              label="What is it?"
              value={kind}
              onValueChange={(v) => setKind(v as Purchase["kind"])}
              options={[
                { value: "optional", label: "Optional, it could wait" },
                { value: "training", label: "Training" },
                { value: "salary", label: "Salary for myself" },
                { value: "other", label: "Something the company needs" },
              ]}
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit">Check</Button>
          <div role="status">
            {result && (
              <>
                <p className="forecast-headline">
                  {ANSWERS[result.answer]}
                  {result.until ? ` until ${longDate(result.until)}` : ""}
                </p>
                <p>{result.reason}</p>
                {result.broken.map((b) => (
                  <p className="field-hint" key={b.rule}>
                    Breaks your rule “
                    {RULE_TEXT[b.rule](ruleContext.rules, currency)}”.{" "}
                    {b.reason}
                  </p>
                ))}
                {(
                  [
                    ["Free to spend now", result.free.before],
                    ["Free to spend after", result.free.after],
                    [
                      `Lowest point now, ${shortDate(result.lowest.before.date)}`,
                      result.lowest.before.balance,
                    ],
                    [
                      `Lowest point after, ${shortDate(result.lowest.after.date)}`,
                      result.lowest.after.balance,
                    ],
                  ] as const
                ).map(([label, value]) => (
                  <div className="statement-row" key={label}>
                    <span>{label}</span>
                    <strong>{money(value, currency)}</strong>
                  </div>
                ))}
                <p className="field-hint">
                  Estimate, from what is known today.
                  {free.missing.length
                    ? ` Not included: ${free.missing.join(", and ")}.`
                    : ""}
                </p>
              </>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

function TaxForm({ onClose }: { onClose: () => void }) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    { currency, taxReserve } = workspace.company!;
  const [amount, setAmount] = useState(
    taxReserve === null ? "" : minorToInput(taxReserve, currency),
  );
  return (
    <FormDialog
      title="Tax set aside"
      submitLabel="Save"
      onClose={onClose}
      onSubmit={() =>
        send(
          "PUT",
          "tax-reserve",
          {
            amount: amount.trim() ? parseTyped(amount, currency) : null,
            date: today(),
          },
          "Free to spend is up to date.",
        )
      }
    >
      <Field
        label={`VAT and corporation tax you owe or expect to owe (${currency})`}
        hint="Enter 0 only if you know nothing is owed. Leave it empty if you do not know."
      >
        <Input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function RulesForm({ onClose }: { onClose: () => void }) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company!.currency,
    saved = spendingRules(workspace.company);
  const [on, setOn] = useState({
      payout: saved.payout.on,
      training: saved.training.on,
      salary: saved.salary.on,
      personal: saved.personal.on,
    }),
    [days, setDays] = useState(String(saved.payout.days)),
    [reserve, setReserve] = useState(String(saved.training.months)),
    [revenue, setRevenue] = useState(
      minorToInput(saved.salary.amount, currency),
    ),
    [held, setHeld] = useState(String(saved.salary.months));
  const toggle = (kind: RuleKind, label: string) => (
    <label className="checkbox-label">
      <Checkbox
        checked={on[kind]}
        onCheckedChange={(value) => setOn({ ...on, [kind]: value === true })}
      />
      {label}
    </label>
  );
  const number = (
    label: string,
    value: string,
    change: (value: string) => void,
  ) => (
    <Field label={label}>
      <Input
        required
        type="number"
        min={1}
        max={60}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </Field>
  );
  return (
    <FormDialog
      title="Spending rules"
      submitLabel="Save rules"
      onClose={onClose}
      onSubmit={() =>
        send(
          "PUT",
          "spending-rules",
          {
            payout: { on: on.payout, days: Number(days) },
            training: { on: on.training, months: Number(reserve) },
            salary: {
              on: on.salary,
              amount: parseTyped(revenue, currency),
              months: Number(held),
            },
            personal: { on: on.personal },
          } satisfies SpendingRules,
          "Rules saved.",
        )
      }
    >
      {toggle("payout", "No optional purchase just after a payout")}
      {number("Days to wait after a payout", days, setDays)}
      {toggle("training", "No training purchase until there is a reserve")}
      {number("Months of costs the reserve must cover", reserve, setReserve)}
      {toggle("salary", "No salary until recurring revenue is steady")}
      <div className="form-grid">
        <Field label={`Recurring revenue a month (${currency})`}>
          <Input
            required
            inputMode="decimal"
            value={revenue}
            onChange={(e) => setRevenue(e.target.value)}
          />
        </Field>
        {number("Months it must hold", held, setHeld)}
      </div>
      {toggle("personal", "No personal spending on the company account")}
    </FormDialog>
  );
}

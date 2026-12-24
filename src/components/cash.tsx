import { useState } from "react";
import { Landmark, Pencil, Plus } from "lucide-react";
import { likelyCauses, unassignedTransactions } from "@/lib/cash";
import { longDate, lowestPointReason, sumOf } from "@/lib/cash-view";
import type { ForecastItem } from "@/lib/forecast";
import { minorToInput, parseTyped } from "@/lib/money";
import type { BankAccount, PlannedItem } from "@/lib/types";
import { money, shortDate, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { Figure } from "./figure";
import { ForecastChart } from "./forecast-chart";
import { FormDialog } from "./form-dialog";
import { Button } from "./ui/button";
import { DataTable } from "./ui/data-table";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

type Editing =
  | { form: "account"; account?: BankAccount }
  | { form: "check"; account: BankAccount }
  | { form: "planned"; item?: PlannedItem }
  | { form: "loan" };

export function Cash() {
  const { workspace, canEdit } = useWorkspace(),
    view = useCash(),
    send = useCompanyApi(),
    [editing, setEditing] = useState<Editing | null>(null);
  const { position, forecast, explain, loan } = view,
    currency = workspace.company?.currency,
    date = today(),
    unassigned = unassignedTransactions(workspace.entries);
  const close = () => setEditing(null);
  return (
    <>
      <PageHeader
        title="Cash"
        actions={
          <Button
            variant={workspace.accounts.length ? "outline" : "default"}
            disabled={!canEdit}
            onClick={() => setEditing({ form: "account" })}
          >
            <Plus size={16} />
            Add bank account
          </Button>
        }
      />
      {!workspace.accounts.length && (
        <section className="panel">
          <Empty
            icon={<Landmark size={24} />}
            title="How much money is in the bank?"
            description="Add your bank account with a balance from a statement. Evora then works out what should be there and compares it with your bank."
          />
        </section>
      )}
      <div className="cash-grid">
        {position.accounts.map((r) => {
          const { account, check, expected, difference } = r;
          const movements = workspace.entries.filter(
            (e) =>
              e.kind === "transaction" &&
              e.accountId === account.id &&
              e.date >= account.openingDate &&
              e.date <= (check?.date ?? date),
          );
          return (
            <section
              className="panel"
              key={account.id}
              aria-label={account.name}
            >
              <PanelHeading
                title={account.name}
                action={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${account.name}`}
                    disabled={!canEdit}
                    onClick={() => setEditing({ form: "account", account })}
                  >
                    <Pencil size={15} />
                  </Button>
                }
              />
              <div className="statement-body">
                <div className="statement-row">
                  <span>
                    {check
                      ? `Bank showed on ${longDate(check.date)}`
                      : "Bank’s balance"}
                  </span>
                  <strong>
                    {check ? money(check.balance, currency) : "Not confirmed"}
                  </strong>
                </div>
                <div className="statement-row">
                  <span>Expected {check ? "that day" : "today"}</span>
                  <strong>
                    <Figure
                      amount={expected}
                      currency={currency}
                      explanation={sumOf(
                        `Expected balance of ${account.name}`,
                        "Opening balance + transactions since.",
                        movements,
                        [
                          {
                            label: "Opening balance",
                            amount: account.openingBalance,
                            note: `Start of ${longDate(account.openingDate)}`,
                          },
                          {
                            label: "Transactions since",
                            amount: expected - account.openingBalance,
                          },
                        ],
                      )}
                    />
                  </strong>
                </div>
                {difference !== null && (
                  <div className="statement-total">
                    <span>Difference</span>
                    <strong>{money(difference, currency)}</strong>
                  </div>
                )}
                {difference === 0 && (
                  <p className="field-hint">
                    Your transactions match the bank.
                  </p>
                )}
                {Boolean(difference) && (
                  <div className="notice">
                    <strong>
                      {money(Math.abs(difference!), currency)} is unexplained
                    </strong>
                    <p>Likely causes:</p>
                    <ul>
                      {likelyCauses(r, workspace.entries).map((cause) => (
                        <li key={cause}>{cause}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {canEdit && (
                  <Button
                    onClick={() => setEditing({ form: "check", account })}
                  >
                    Confirm the balance
                  </Button>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {unassigned.length > 0 && workspace.accounts.length > 0 && (
        <div className="notice">
          <strong>
            {unassigned.length}{" "}
            {unassigned.length === 1 ? "transaction is" : "transactions are"}{" "}
            not in any account
          </strong>
          <p>
            They do not count in an expected balance. Together they add up to{" "}
            {money(
              unassigned.reduce((s, e) => s + e.amount, 0),
              currency,
            )}
            .
          </p>
          {canEdit &&
            workspace.accounts
              .map((account) => ({
                account,
                count: unassigned.filter((e) => e.date >= account.openingDate)
                  .length,
              }))
              .filter(({ count }) => count > 0)
              .map(({ account, count }) => (
                <Button
                  key={account.id}
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    send<{ assigned: number }>(
                      "POST",
                      `accounts/${account.id}/assign`,
                      undefined,
                      (r) => `${r.assigned} moved to ${account.name}.`,
                    ).catch(showError)
                  }
                >
                  Put {count} in {account.name}
                </Button>
              ))}
        </div>
      )}
      <section className="panel cash-section" aria-label="Forecast">
        <PanelHeading
          title="The next 90 days"
          action={
            <Button
              variant="outline"
              size="sm"
              disabled={!canEdit}
              onClick={() => setEditing({ form: "planned" })}
            >
              <Plus size={15} />
              Add expected money
            </Button>
          }
        />
        <div className="statement-body">
          <p className="forecast-headline">
            Lowest point:{" "}
            <Figure
              amount={forecast?.lowest.balance ?? null}
              currency={currency}
              explanation={explain.lowest}
            />
          </p>
          <p className="muted">
            {forecast
              ? `${lowestPointReason(view, date)}. ${
                  forecast.runsOutOn
                    ? `The account goes below zero on ${longDate(forecast.runsOutOn)}.`
                    : "It stays above zero for the whole period, as far as we know."
                }`
              : explain.lowest.note}
          </p>
        </div>
        {forecast && <ForecastChart forecast={forecast} currency={currency} />}
        <ForecastTable
          items={view.items}
          currency={currency}
          onEdit={(id) => {
            const item = workspace.planned.find((p) => p.id === id);
            if (item) setEditing({ form: "planned", item });
          }}
        />
        <p className="panel-note">
          The line uses certain and expected items, at the end of each day.
          Possible items, such as a refund you asked for, are listed but not
          counted. New sales that nobody has invoiced are not in the forecast:
          add them if you expect them.
        </p>
      </section>
      <section className="panel cash-section" aria-label="Director’s loan">
        <PanelHeading
          title="Director’s loan"
          action={
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit}
              onClick={() => setEditing({ form: "loan" })}
            >
              {loan.balance === null
                ? "Add starting balance"
                : "Edit starting balance"}
            </Button>
          }
        />
        <div className="statement-body">
          <div className="statement-row">
            <span>
              {loan.balance === null
                ? "What is owed between you and the company"
                : loan.balance > 0
                  ? "The company owes you"
                  : loan.balance < 0
                    ? "You owe the company"
                    : "Nothing is owed either way"}
            </span>
            <strong>
              <Figure
                amount={loan.balance === null ? null : Math.abs(loan.balance)}
                currency={currency}
                explanation={explain.loan}
              />
            </strong>
          </div>
          <div className="statement-row">
            <span>Money you put in</span>
            <strong>{money(loan.contributed, currency)}</strong>
          </div>
          <div className="statement-row">
            <span>Personal spending from company accounts</span>
            <strong>{money(loan.spent, currency)}</strong>
          </div>
          <p className="field-hint">
            {loan.balance === null
              ? explain.loan.note
              : "Personal spending is not a business cost, and money you put in is not revenue."}
          </p>
        </div>
      </section>
      {editing?.form === "account" && (
        <AccountForm account={editing.account} onClose={close} />
      )}
      {editing?.form === "check" && (
        <CheckForm account={editing.account} onClose={close} />
      )}
      {editing?.form === "planned" && (
        <PlannedForm item={editing.item} onClose={close} />
      )}
      {editing?.form === "loan" && <LoanForm onClose={close} />}
    </>
  );
}

const CERTAINTY = {
  certain: "Certain",
  expected: "Expected",
  possible: "Possible",
};
function ForecastTable({
  items,
  currency,
  onEdit,
}: {
  items: ForecastItem[];
  currency?: string;
  onEdit: (id: string) => void;
}) {
  const { workspace, openEntry, canEdit } = useWorkspace();
  if (!items.length)
    return (
      <Empty
        title="No future items yet"
        description="Confirm your recurring bills, add unpaid invoices, or add money you expect."
      />
    );
  return (
    <DataTable
      rows={items}
      rowKey={(i) => i.id}
      columns={[
        { id: "date", header: "Date", cell: (i) => shortDate(i.date) },
        {
          id: "title",
          header: "Item",
          cell: (i) => {
            const invoice =
              i.source === "invoice" &&
              workspace.entries.find((e) => e.id === i.sourceId);
            return (
              <span className="cell-stack">
                {invoice ? (
                  <button
                    className="text-link"
                    onClick={() => openEntry(invoice)}
                  >
                    {i.title}
                  </button>
                ) : i.source === "planned" && canEdit ? (
                  <button
                    className="text-link"
                    onClick={() => onEdit(i.sourceId)}
                  >
                    {i.title}
                  </button>
                ) : (
                  i.title
                )}
                {i.note && <small>{i.note}</small>}
              </span>
            );
          },
        },
        {
          id: "certainty",
          header: "How sure",
          cell: (i) => (
            <span className="category-badge">{CERTAINTY[i.certainty]}</span>
          ),
        },
        {
          id: "amount",
          header: "Amount",
          cell: (i) => money(i.amount, currency),
          align: "right",
          cellClassName: "right",
        },
      ]}
    />
  );
}

function AccountForm({
  account,
  onClose,
}: {
  account?: BankAccount;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency;
  const [name, setName] = useState(account?.name || ""),
    [balance, setBalance] = useState(
      account ? minorToInput(account.openingBalance, currency) : "",
    ),
    [date, setDate] = useState(account?.openingDate || today());
  return (
    <FormDialog
      title={account ? "Edit bank account" : "Add bank account"}
      submitLabel={account ? "Save changes" : "Add account"}
      onClose={onClose}
      onSubmit={() =>
        send(
          account ? "PUT" : "POST",
          account ? `accounts/${account.id}` : "accounts",
          {
            name,
            openingBalance: parseTyped(balance, currency),
            openingDate: date,
          },
          account ? "Account updated." : "Account added.",
        )
      }
    >
      <Field label="Account name">
        <Input
          required
          autoFocus
          maxLength={80}
          placeholder="e.g. Main account"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field
          label={`Opening balance (${currency})`}
          hint="Use a minus sign if it was overdrawn."
        >
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
        </Field>
        <Field
          label="Opening date"
          hint="The balance at the start of this day, before its payments."
        >
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      <p className="field-hint">
        Choose a date before the first transaction you want to track. Accounts
        use the company currency.
      </p>
    </FormDialog>
  );
}

export function CheckForm({
  account,
  onClose,
}: {
  account: BankAccount;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    [balance, setBalance] = useState(""),
    [date, setDate] = useState(today());
  return (
    <FormDialog
      title={`What does ${account.name} show?`}
      submitLabel="Save balance"
      onClose={onClose}
      onSubmit={() =>
        send(
          "POST",
          `accounts/${account.id}/checks`,
          { balance: parseTyped(balance, currency), date },
          "Balance recorded.",
        )
      }
    >
      <div className="form-grid">
        <Field label={`Balance in the bank (${currency})`}>
          <Input
            required
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
        </Field>
        <Field label="On">
          <Input
            required
            type="date"
            min={account.openingDate}
            max={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      <p className="field-hint">
        Copy the figure from your bank. If it differs from your transactions,
        Evora shows the difference and changes nothing.
      </p>
    </FormDialog>
  );
}

function PlannedForm({
  item,
  onClose,
}: {
  item?: PlannedItem;
  onClose: () => void;
}) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency;
  const [type, setType] = useState<string>(item?.type || "payout"),
    [title, setTitle] = useState(item?.title || ""),
    [direction, setDirection] = useState(
      item && item.amount < 0 ? "out" : "in",
    ),
    [amount, setAmount] = useState(
      item ? minorToInput(Math.abs(item.amount), currency) : "",
    ),
    [date, setDate] = useState(item?.date || today()),
    [certainty, setCertainty] = useState<string>(item?.certainty || "expected");
  const other = type === "other";
  return (
    <FormDialog
      title={item ? "Edit expected money" : "Add expected money"}
      submitLabel={item ? "Save changes" : "Add to forecast"}
      onClose={onClose}
      onSubmit={() =>
        send(
          item ? "PUT" : "POST",
          item ? `planned/${item.id}` : "planned",
          {
            type,
            title,
            amount:
              Math.abs(parseTyped(amount, currency)) *
              (other && direction === "out" ? -1 : 1),
            date,
            certainty: type === "refund" ? "possible" : certainty,
          },
          "Forecast updated.",
        )
      }
    >
      <Field label="What is it?">
        <Select
          label="Type of expected money"
          value={type}
          onValueChange={setType}
          options={[
            { value: "payout", label: "A payout, such as Stripe" },
            { value: "refund", label: "A refund you asked for" },
            { value: "other", label: "Something else" },
          ]}
        />
      </Field>
      <Field label="Description">
        <Input
          required
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label={`Amount (${currency})`}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Date">
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      {type === "refund" ? (
        <p className="field-hint">
          A refund stays “possible” until the money arrives, so it does not
          change the main forecast.
        </p>
      ) : (
        <div className="form-grid">
          {other && (
            <Field label="Direction">
              <Select
                label="Direction"
                value={direction}
                onValueChange={setDirection}
                options={[
                  { value: "in", label: "Money in" },
                  { value: "out", label: "Money out" },
                ]}
              />
            </Field>
          )}
          <Field label="How sure are you?">
            <Select
              label="How sure are you?"
              value={certainty}
              onValueChange={setCertainty}
              options={Object.entries(CERTAINTY).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Field>
        </div>
      )}
      {item && (
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            send(
              "DELETE",
              `planned/${item.id}`,
              undefined,
              "Removed from the forecast.",
            ).then(onClose, showError)
          }
        >
          It arrived, or it is not coming
        </Button>
      )}
    </FormDialog>
  );
}

function LoanForm({ onClose }: { onClose: () => void }) {
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    company = workspace.company!,
    opening = company.directorLoanOpening;
  const [who, setWho] = useState((opening ?? 0) < 0 ? "director" : "company"),
    [amount, setAmount] = useState(
      opening === null ? "" : minorToInput(Math.abs(opening), company.currency),
    ),
    [date, setDate] = useState(company.directorLoanDate || today());
  return (
    <FormDialog
      title="Director’s loan starting balance"
      submitLabel="Save"
      onClose={onClose}
      onSubmit={() =>
        send(
          "PUT",
          "director-loan",
          {
            opening:
              Math.abs(parseTyped(amount, company.currency)) *
              (who === "director" ? -1 : 1),
            date,
          },
          "Starting balance saved.",
        )
      }
    >
      <Field label="Who owed whom?">
        <Select
          label="Who owed whom?"
          value={who}
          onValueChange={setWho}
          options={[
            { value: "company", label: "The company owed me" },
            { value: "director", label: "I owed the company" },
          ]}
        />
      </Field>
      <div className="form-grid">
        <Field label={`Amount (${company.currency})`}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="At the start of">
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      <p className="field-hint">
        Your accountant’s last accounts show this figure. Only personal
        transactions from this date are added to it.
      </p>
    </FormDialog>
  );
}

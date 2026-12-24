import { t, useI18n, plural } from "@/lib/i18n/react";
import { useState } from "react";
import { Landmark, Pencil, Plus } from "lucide-react";
import { likelyCauses, unassignedTransactions } from "@/lib/cash";
import { longDate, lowestPointReason, sumOf } from "@/lib/cash-view";
import { minorToInput, parseTyped } from "@/lib/money";
import type { BankAccount } from "@/lib/types";
import { money, today } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { Empty, PageHeader, PanelHeading } from "./common";
import { Figure } from "./figure";
import { ForecastChart } from "./forecast-chart";
import { ExpectedTable, PlannedForm } from "./expected-money";
import { FormDialog } from "./form-dialog";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";

type Editing =
  | { form: "account"; account?: BankAccount }
  | { form: "check"; account: BankAccount }
  | { form: "planned" }
  | { form: "loan" };

export function Cash() {
  useI18n();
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
        title={t("Cash")}
        actions={
          <Button
            variant={workspace.accounts.length ? "outline" : "default"}
            disabled={!canEdit}
            onClick={() => setEditing({ form: "account" })}
          >
            <Plus size={16} />
            {t("Add bank account")}
          </Button>
        }
      />
      {!workspace.accounts.length && (
        <section className="panel">
          <Empty
            icon={<Landmark size={24} />}
            title={t("How much money is in the bank?")}
            description={t(
              "Add your bank account with a balance from a statement. Evora then works out what should be there and compares it with your bank.",
            )}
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
                    aria-label={t("Edit {name}", { name: account.name })}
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
                      ? t("Bank showed on {date}", {
                          date: longDate(check.date),
                        })
                      : t("Bank’s balance")}
                  </span>
                  <strong>
                    {check
                      ? money(check.balance, currency)
                      : t("Not confirmed")}
                  </strong>
                </div>
                <div className="statement-row">
                  <span>
                    {check ? t("Expected that day") : t("Expected today")}
                  </span>
                  <strong>
                    <Figure
                      amount={expected}
                      currency={currency}
                      explanation={sumOf(
                        t("Expected balance of {name}", { name: account.name }),
                        t("Opening balance + transactions since."),
                        movements,
                        [
                          {
                            label: t("Opening balance"),
                            amount: account.openingBalance,
                            note: t("Start of {date}", {
                              date: longDate(account.openingDate),
                            }),
                          },
                          {
                            label: t("Transactions since"),
                            amount: expected - account.openingBalance,
                          },
                        ],
                      )}
                    />
                  </strong>
                </div>
                {difference !== null && (
                  <div className="statement-total">
                    <span>{t("Difference")}</span>
                    <strong>{money(difference, currency)}</strong>
                  </div>
                )}
                {difference === 0 && (
                  <p className="field-hint">
                    {t("Your transactions match the bank.")}
                  </p>
                )}
                {Boolean(difference) && (
                  <div className="notice">
                    <strong>
                      {t("{amount} is unexplained", {
                        amount: money(Math.abs(difference!), currency),
                      })}
                    </strong>
                    <p>{t("Likely causes:")}</p>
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
                    {t("Confirm the balance")}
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
            {plural(
              unassigned.length,
              "{count} transaction is not in any account",
              "{count} transactions are not in any account",
            )}
          </strong>
          <p>
            {t(
              "They do not count in an expected balance. Together they add up to {amount}.",
              {
                amount: money(
                  unassigned.reduce((s, e) => s + e.amount, 0),
                  currency,
                ),
              },
            )}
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
                      (r) =>
                        t("{assigned} moved to {name}.", {
                          assigned: r.assigned,
                          name: account.name,
                        }),
                    ).catch(showError)
                  }
                >
                  {t("Put {count} in {name}", { count, name: account.name })}
                </Button>
              ))}
        </div>
      )}
      <section className="panel cash-section" aria-label={t("Forecast")}>
        <PanelHeading
          title={t("The next 90 days")}
          action={
            <Button
              variant="outline"
              size="sm"
              disabled={!canEdit}
              onClick={() => setEditing({ form: "planned" })}
            >
              <Plus size={15} />
              {t("Add expected money")}
            </Button>
          }
        />
        <div className="statement-body">
          <p className="forecast-headline">
            {t("Lowest point:")}{" "}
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
                    ? t("The account goes below zero on {date}.", {
                        date: longDate(forecast.runsOutOn),
                      })
                    : t(
                        "It stays above zero for the whole period, as far as we know.",
                      )
                }`
              : explain.lowest.note}
          </p>
        </div>
        {forecast && <ForecastChart forecast={forecast} currency={currency} />}
        <ExpectedTable items={view.items} limit={8} />
        <p className="panel-note">
          {t(
            "The line uses certain and expected items, at the end of each day. Possible items, such as a refund you asked for, are listed but not counted. New sales that nobody has invoiced are not in the forecast: add them if you expect them.",
          )}
        </p>
      </section>
      <section className="panel cash-section" aria-label={t("Director’s loan")}>
        <PanelHeading
          title={t("Director’s loan")}
          action={
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit}
              onClick={() => setEditing({ form: "loan" })}
            >
              {loan.balance === null
                ? t("Add starting balance")
                : t("Edit starting balance")}
            </Button>
          }
        />
        <div className="statement-body">
          <div className="statement-row">
            <span>
              {loan.balance === null
                ? t("What is owed between you and the company")
                : loan.balance > 0
                  ? t("The company owes you")
                  : loan.balance < 0
                    ? t("You owe the company")
                    : t("Nothing is owed either way")}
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
            <span>{t("Money you put in")}</span>
            <strong>{money(loan.contributed, currency)}</strong>
          </div>
          <div className="statement-row">
            <span>{t("Personal spending from company accounts")}</span>
            <strong>{money(loan.spent, currency)}</strong>
          </div>
          <p className="field-hint">
            {loan.balance === null
              ? explain.loan.note
              : t(
                  "Personal spending is not a business cost, and money you put in is not revenue.",
                )}
          </p>
        </div>
      </section>
      {editing?.form === "account" && (
        <AccountForm account={editing.account} onClose={close} />
      )}
      {editing?.form === "check" && (
        <CheckForm account={editing.account} onClose={close} />
      )}
      {editing?.form === "planned" && <PlannedForm onClose={close} />}
      {editing?.form === "loan" && <LoanForm onClose={close} />}
    </>
  );
}

function AccountForm({
  account,
  onClose,
}: {
  account?: BankAccount;
  onClose: () => void;
}) {
  useI18n();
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
      title={account ? t("Edit bank account") : t("Add bank account")}
      submitLabel={account ? t("Save changes") : t("Add account")}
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
          account ? t("Account updated.") : t("Account added."),
        )
      }
    >
      <Field label={t("Account name")}>
        <Input
          required
          autoFocus
          maxLength={80}
          placeholder={t("e.g. Main account")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field
          label={t("Opening balance ({currency})", { currency })}
          hint={t("Use a minus sign if it was overdrawn.")}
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
          label={t("Opening date")}
          hint={t("The balance at the start of this day, before its payments.")}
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
        {t(
          "Choose a date before the first transaction you want to track. Accounts use the company currency.",
        )}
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
  useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    currency = workspace.company?.currency,
    [balance, setBalance] = useState(""),
    [date, setDate] = useState(today());
  return (
    <FormDialog
      title={t("What does {name} show?", { name: account.name })}
      submitLabel={t("Save balance")}
      onClose={onClose}
      onSubmit={() =>
        send(
          "POST",
          `accounts/${account.id}/checks`,
          { balance: parseTyped(balance, currency), date },
          t("Balance recorded."),
        )
      }
    >
      <div className="form-grid">
        <Field label={t("Balance in the bank ({currency})", { currency })}>
          <Input
            required
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          />
        </Field>
        <Field label={t("On")}>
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
        {t(
          "Copy the figure from your bank. If it differs from your transactions, Evora shows the difference and changes nothing.",
        )}
      </p>
    </FormDialog>
  );
}

function LoanForm({ onClose }: { onClose: () => void }) {
  useI18n();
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
      title={t("Director’s loan starting balance")}
      submitLabel={t("Save")}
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
          t("Starting balance saved."),
        )
      }
    >
      <Field label={t("Who owed whom?")}>
        <Select
          label={t("Who owed whom?")}
          value={who}
          onValueChange={setWho}
          options={[
            { value: "company", label: t("The company owed me") },
            { value: "director", label: t("I owed the company") },
          ]}
        />
      </Field>
      <div className="form-grid">
        <Field label={t("Amount ({currency})", { currency: company.currency })}>
          <Input
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label={t("At the start of")}>
          <Input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>
      <p className="field-hint">
        {t(
          "Your accountant’s last accounts show this figure. Only personal transactions from this date are added to it.",
        )}
      </p>
    </FormDialog>
  );
}

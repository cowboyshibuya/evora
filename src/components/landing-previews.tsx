import { useMemo, type ReactNode } from "react";
import { demoWorkspace } from "@/lib/demo";
import { isOutstandingInvoice } from "@/lib/invoices";
import { t, useI18n } from "@/lib/i18n/react";
import { money, today } from "@/lib/utils";
import { WorkspaceContext, useWorkspace } from "@/lib/workspace-context";
import { useCash } from "@/hooks/use-cash";
import { PartyAvatar, PanelHeading } from "./common";
import { ForecastChart } from "./forecast-chart";
import { invoiceFinancialColumns } from "./invoice-columns";
import { Overview } from "./overview";
import { DataTable } from "./ui/data-table";

/*
 * The app's own components on the sample company. Nothing here is saved.
 * Every preview is a picture: hidden from assistive technology and inert.
 */

const nothing = () => {},
  later = async () => {};

function Sample({ children }: { children: ReactNode }) {
  const date = today();
  const workspace = useMemo(() => demoWorkspace(new Date()), [date]);
  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        switchCompany: nothing,
        saveEntry: later,
        refreshLogo: later,
        deleteEntry: nothing,
        openEntry: nothing,
        editEntry: nothing,
        createEntry: nothing,
        quickAdd: nothing,
        exportData: nothing,
        uploadFiles: later,
        chooseFiles: nothing,
        reload: later,
        offerRule: nothing,
        canEdit: true,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

function Picture({ children }: { children: ReactNode }) {
  return (
    <Sample>
      <div className="landing-picture" aria-hidden="true" inert>
        {children}
      </div>
    </Sample>
  );
}

export const OverviewPreview = () => (
  <Picture>
    <Overview />
  </Picture>
);

function Forecast() {
  useI18n();
  const { workspace } = useWorkspace(),
    { forecast } = useCash(),
    currency = workspace.company?.currency;
  if (!forecast) return null;
  return (
    <section className="panel">
      <PanelHeading title={t("The next 90 days")} />
      <div className="statement-body">
        <p className="forecast-headline">
          {t("Lowest point:")} {money(forecast.lowest.balance, currency)}
        </p>
      </div>
      <ForecastChart forecast={forecast} currency={currency} />
    </section>
  );
}
export const ForecastPreview = () => (
  <Picture>
    <Forecast />
  </Picture>
);

function UnpaidInvoices() {
  useI18n();
  const { workspace } = useWorkspace(),
    currency = workspace.company?.currency,
    rows = workspace.entries.filter(isOutstandingInvoice);
  return (
    <section className="panel">
      <PanelHeading title={t("Unpaid client invoices")} />
      <div className="panel-figure">
        {money(
          rows.reduce((sum, e) => sum + e.amount, 0),
          currency,
        )}
      </div>
      <DataTable
        rows={rows}
        rowKey={(entry) => entry.id}
        columns={[
          {
            id: "party",
            header: t("Client"),
            cell: (entry) => (
              <span className="client-inline">
                <PartyAvatar name={String(entry.data.client)} />
                {String(entry.data.client)}
              </span>
            ),
          },
          ...invoiceFinancialColumns(currency),
        ]}
      />
    </section>
  );
}
export const InvoicesPreview = () => (
  <Picture>
    <UnpaidInvoices />
  </Picture>
);

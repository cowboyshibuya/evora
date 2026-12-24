import { t, useI18n, plural } from "@/lib/i18n/react";
import type { Scope } from "@/lib/types";
import { SCOPE_OPTIONS } from "@/lib/transaction-options";
import { unclearSuppliers, supplierKey } from "@/lib/classification";
import { useCompanyApi } from "@/hooks/use-company-api";
import { useWorkspace } from "@/lib/workspace-context";
import { FormDialog } from "./form-dialog";

export interface RuleOffer {
  supplier: string;
  scope: Scope;
  category: string;
}
export function RuleDialog({
  supplier,
  scope,
  category,
  onClose,
}: RuleOffer & { onClose: () => void }) {
  useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi();
  const label = t(
    SCOPE_OPTIONS.find((o) => o.value === scope)!.label,
  ).toLowerCase();
  const others =
    unclearSuppliers(workspace.entries).find(
      (g) => g.key === supplierKey(supplier),
    )?.entries.length || 0;
  return (
    <FormDialog
      title={t("Always treat {supplier} as {label}?", {
        supplier,
        label,
      })}
      submitLabel={t("Always")}
      onClose={onClose}
      onSubmit={() =>
        send(
          "POST",
          "rules",
          { supplier, scope, category },
          t("{supplier} will be classified for you.", { supplier }),
        )
      }
    >
      <p>
        {t(
          "New transactions from this supplier will be saved as “{label}” in “{group}”.",
          { label, group: t(category) },
        )}
        {others > 0 &&
          " " +
            plural(
              others,
              "{count} unclear transaction changes now.",
              "{count} unclear transactions change now.",
            )}
      </p>
      <p className="field-hint">
        {t("You can delete this rule on the Transactions page.")}
      </p>
    </FormDialog>
  );
}

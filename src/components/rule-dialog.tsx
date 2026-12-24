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
  const { workspace } = useWorkspace(),
    send = useCompanyApi();
  const label = SCOPE_OPTIONS.find((o) => o.value === scope)!.label;
  const others =
    unclearSuppliers(workspace.entries).find(
      (g) => g.key === supplierKey(supplier),
    )?.entries.length || 0;
  return (
    <FormDialog
      title={`Always treat ${supplier} as ${label.toLowerCase()}?`}
      submitLabel="Always"
      onClose={onClose}
      onSubmit={() =>
        send(
          "POST",
          "rules",
          { supplier, scope, category },
          `${supplier} will be classified for you.`,
        )
      }
    >
      <p>
        New transactions from this supplier will be saved as{" "}
        <strong>{label.toLowerCase()}</strong> in <strong>{category}</strong>.
        {others > 0 &&
          ` ${others} unclear ${others === 1 ? "transaction changes" : "transactions change"} now.`}
      </p>
      <p className="field-hint">
        You can delete this rule on the Transactions page.
      </p>
    </FormDialog>
  );
}

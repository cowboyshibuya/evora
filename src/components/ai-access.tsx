import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { longDate } from "@/lib/cash-view";
import { canManageCompany } from "@/lib/permissions";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { PanelHeading } from "./common";
import { FormDialog } from "./form-dialog";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Field, Input } from "./ui/input";

/** Tokens for the read-only MCP server. */
export function AiAccess() {
  useI18n();
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    admin = canManageCompany(workspace.company?.role),
    [adding, setAdding] = useState(false),
    [name, setName] = useState(""),
    [token, setToken] = useState("");
  const address = `${window.location.origin}/api/mcp`;
  return (
    <section className="panel settings-panel" aria-label={t("AI access")}>
      <PanelHeading
        title={t("AI access")}
        action={
          admin && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus size={14} />
              {t("Create token")}
            </Button>
          )
        }
      />
      <p className="panel-note">
        {t(
          "Off until you create a token. A token lets one AI assistant read this company’s CFO brief, forecast, transactions, bills and customer plans through MCP. It cannot change anything, and it cannot read documents, notes, contacts or your Stripe key. What it reads goes to that assistant’s provider.",
        )}
      </p>
      {workspace.tokens.map((token) => (
        <div className="classify-row" key={token.id}>
          <div>
            <strong>{token.name}</strong>
            <small>
              {t("Ends in {hint}. Created {date}. ", {
                hint: token.hint,
                date: longDate(token.createdAt.slice(0, 10)),
              })}
              {token.lastUsedAt
                ? t("Last used {date}.", {
                    date: longDate(token.lastUsedAt.slice(0, 10)),
                  })
                : t("Never used.")}
            </small>
          </div>
          {admin && (
            <Button
              size="sm"
              variant="outline"
              aria-label={t("Revoke {name}", { name: token.name })}
              onClick={() =>
                send(
                  "DELETE",
                  `tokens/${token.id}`,
                  undefined,
                  t("Token revoked. It no longer works."),
                ).catch(showError)
              }
            >
              {t("Revoke")}
            </Button>
          )}
        </div>
      ))}
      {adding && (
        <FormDialog
          title={t("Create token")}
          submitLabel={t("Create token")}
          onClose={() => setAdding(false)}
          onSubmit={async () => {
            const result = await send<{ token: string }>("POST", "tokens", {
              name,
            });
            setName("");
            setToken(result.token);
          }}
        >
          <Field label={t("Name")} hint={t("Which assistant will use it?")}>
            <Input
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        </FormDialog>
      )}
      {token && (
        <Dialog
          open
          onOpenChange={(open) => !open && setToken("")}
          title={t("Copy your token now")}
          description={t("It is shown once.")}
        >
          <div className="dialog-body">
            <p>
              {t("It is shown once. Evora keeps only a fingerprint of it.")}
            </p>
            <Field label={t("Server address")}>
              <Input
                readOnly
                value={address}
                onFocus={(e) => e.target.select()}
              />
            </Field>
            <Field label={t("Token, sent as “Authorization: Bearer”")}>
              <Input
                readOnly
                value={token}
                onFocus={(e) => e.target.select()}
              />
            </Field>
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(token).then(
                  () => toast.success(t("Token copied.")),
                  () => toast.error(t("Unable to copy. Select it instead.")),
                )
              }
            >
              <Copy size={15} />
              {t("Copy token")}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

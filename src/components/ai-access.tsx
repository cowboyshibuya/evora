import { t, useI18n } from "@/lib/i18n/react";
import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { longDate } from "@/lib/cash-view";
import { canManageCompany } from "@/lib/permissions";
import { useWorkspace } from "@/lib/workspace-context";
import { showError, useCompanyApi } from "@/hooks/use-company-api";
import { SettingsSection } from "./settings-section";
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
      <SettingsSection
        title={t("Access tokens")}
        description={t(
          "Off until you create a token. Each token lets one AI assistant read this company through MCP.",
        )}
        action={
          admin && (
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus size={14} />
              {t("Create token")}
            </Button>
          )
        }
      >
        {workspace.tokens.length ? (
          <div className="settings-list">
            {workspace.tokens.map((token) => (
              <div key={token.id}>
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
          </div>
        ) : (
          <p className="muted">
            {t("No tokens yet. No assistant can read this company.")}
          </p>
        )}
      </SettingsSection>
      <SettingsSection
        title={t("What an assistant sees")}
        description={t("Access is read-only.")}
      >
        <dl className="settings-list">
          <div>
            <dt>{t("It can read")}</dt>
            <dd>
              {t(
                "The CFO brief, forecast, transactions, bills and customer plans.",
              )}
            </dd>
          </div>
          <div>
            <dt>{t("It cannot read")}</dt>
            <dd>{t("Documents, notes, contacts or your Stripe key.")}</dd>
          </div>
          <div>
            <dt>{t("It cannot change")}</dt>
            <dd>{t("Anything in this company.")}</dd>
          </div>
          <div>
            <dt>{t("Where it goes")}</dt>
            <dd>{t("What it reads goes to that assistant’s provider.")}</dd>
          </div>
        </dl>
      </SettingsSection>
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

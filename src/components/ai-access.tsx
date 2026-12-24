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
  const { workspace } = useWorkspace(),
    send = useCompanyApi(),
    admin = canManageCompany(workspace.company?.role),
    [adding, setAdding] = useState(false),
    [name, setName] = useState(""),
    [token, setToken] = useState("");
  const address = `${window.location.origin}/api/mcp`;
  return (
    <section className="panel settings-panel" aria-label="AI access">
      <PanelHeading
        title="AI access"
        action={
          admin && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus size={14} />
              Create token
            </Button>
          )
        }
      />
      <p className="panel-note">
        Off until you create a token. A token lets one AI assistant read this
        company’s CFO brief, forecast, transactions, bills and customer plans
        through MCP. It cannot change anything, and it cannot read documents,
        notes, contacts or your Stripe key. What it reads goes to that
        assistant’s provider.
      </p>
      {workspace.tokens.map((t) => (
        <div className="classify-row" key={t.id}>
          <div>
            <strong>{t.name}</strong>
            <small>
              Ends in {t.hint}. Created {longDate(t.createdAt.slice(0, 10))}.{" "}
              {t.lastUsedAt
                ? `Last used ${longDate(t.lastUsedAt.slice(0, 10))}.`
                : "Never used."}
            </small>
          </div>
          {admin && (
            <Button
              size="sm"
              variant="outline"
              aria-label={`Revoke ${t.name}`}
              onClick={() =>
                send(
                  "DELETE",
                  `tokens/${t.id}`,
                  undefined,
                  "Token revoked. It no longer works.",
                ).catch(showError)
              }
            >
              Revoke
            </Button>
          )}
        </div>
      ))}
      {adding && (
        <FormDialog
          title="Create token"
          submitLabel="Create token"
          onClose={() => setAdding(false)}
          onSubmit={async () => {
            const result = await send<{ token: string }>("POST", "tokens", {
              name,
            });
            setName("");
            setToken(result.token);
          }}
        >
          <Field label="Name" hint="Which assistant will use it?">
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
          title="Copy your token now"
          description="It is shown once."
        >
          <div className="dialog-body">
            <p>It is shown once. Evora keeps only a fingerprint of it.</p>
            <Field label="Server address">
              <Input
                readOnly
                value={address}
                onFocus={(e) => e.target.select()}
              />
            </Field>
            <Field label="Token, sent as “Authorization: Bearer”">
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
                  () => toast.success("Token copied."),
                  () => toast.error("Unable to copy. Select it instead."),
                )
              }
            >
              <Copy size={15} />
              Copy token
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

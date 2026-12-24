import { t, useI18n } from "@/lib/i18n/react";
import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

/** A short form in a dialog: one place for busy, error and close behavior. */
export function FormDialog({
  title,
  submitLabel,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  submitLabel: string;
  onSubmit: () => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
}) {
  useI18n();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSubmit();
            onClose();
          } catch (error) {
            setError((error as Error).message);
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <fieldset className="dialog-fields" disabled={busy}>
            {children}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </fieldset>
        </div>
        <div className="dialog-footer">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 size={15} className="spin" />}
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

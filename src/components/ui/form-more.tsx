import { t, useI18n } from "@/lib/i18n/react";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The optional fields of a form, folded under one line that names them. It
 * opens by itself when a field inside stops the form from being sent.
 */
export function FormMore({
  contains,
  open = false,
  children,
}: {
  /** What is inside, so nobody opens it to find out. */
  contains: string;
  /** Start open, for example when editing a saved record. */
  open?: boolean;
  children: ReactNode;
}) {
  useI18n();
  return (
    <details
      className="form-more"
      ref={(element) => {
        // Set once, so later renders never undo what the person chose.
        if (!element || element.dataset.openedBy) return;
        element.open = open;
        element.dataset.openedBy = "form";
      }}
      onInvalidCapture={(event) => {
        if (event.currentTarget.open) return;
        event.currentTarget.dataset.openedBy = "error";
        event.currentTarget.open = true;
      }}
      onToggle={(event) => {
        const element = event.currentTarget,
          { openedBy } = element.dataset;
        if (!element.open || openedBy === "form") return;
        Promise.allSettled(
          element.getAnimations({ subtree: true }).map((a) => a.finished),
        ).then(() => {
          // The browser could not point at the field while it was folded.
          if (openedBy === "error") element.closest("form")?.reportValidity();
          // On a short screen the new fields would open out of view.
          else element.scrollIntoView({ block: "nearest" });
        });
      }}
    >
      <summary
        onClick={(event) => {
          event.currentTarget.parentElement!.dataset.openedBy = "person";
        }}
      >
        <ChevronRight size={14} />
        {t("More details")}
        <small>{contains}</small>
      </summary>
      <div className="form-more-fields">{children}</div>
    </details>
  );
}

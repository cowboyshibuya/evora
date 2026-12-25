import { t, useI18n } from "@/lib/i18n/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Inbox,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useProfileLogo } from "@/hooks/use-profile-logo";
import { cn, initials } from "@/lib/utils";
import type { Entry } from "@/lib/types";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Checkbox } from "./ui/checkbox";
import { Halftone } from "./halftone";
import { Dropdown, DropdownItem, DropdownSeparator } from "./ui/dropdown-menu";

export function Logo() {
  useI18n();
  return (
    <span className="brand">
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="m4 23 8-15h7L11 23H4Z" fill="currentColor" />
        <path d="m14 23 8-15h6l-8 15h-6Z" fill="currentColor" opacity=".5" />
        <path d="M10 26h18v-5H13l-3 5Z" fill="currentColor" />
      </svg>
      <span>
        {t("evora")}
        <span className="brand-dot">.</span>
      </span>
    </span>
  );
}
export function Avatar({
  name,
  image,
  className,
  tone = "default",
}: {
  name: string;
  /** A picture to show instead of initials; initials return if it fails. */
  image?: string | null;
  className?: string;
  tone?: "default" | "party";
}) {
  useI18n();
  const [failedImage, setFailedImage] = useState<string>();
  return (
    <span
      className={cn(
        "avatar",
        tone === "party" && `avatar-party avatar-${name.length % 4}`,
        className,
      )}
      aria-hidden="true"
    >
      {image && image !== failedImage ? (
        <img
          referrerPolicy="no-referrer"
          src={image}
          alt=""
          onError={() => setFailedImage(image)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  useI18n();
  const label = value.replaceAll("_", " ");
  return (
    <Badge variant="outline" className={cn("status", `status-${value}`)}>
      <span className="status-dot" />
      {t(label)}
    </Badge>
  );
}
export function Empty({
  title = "Nothing here yet",
  description,
  action,
  icon = <Inbox size={24} />,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  useI18n();
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h3>{t(title)}</h3>
      <p>{t(description)}</p>
      {action}
    </div>
  );
}
export function Loading() {
  useI18n();
  return (
    <div className="app-loading">
      <Halftone className="loading-tree" />
      <p>{t("Getting your workspace ready…")}</p>
    </div>
  );
}
/** The controls that lead a page. Its title sits in the top bar. */
export function PageActions({ children }: { children: ReactNode }) {
  return <div className="page-actions">{children}</div>;
}
export function PanelHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  useI18n();
  return (
    <div className="panel-heading">
      <div>
        <h2>{t(title)}</h2>
      </div>
      {action}
    </div>
  );
}
export function RecordMenu({
  onEdit,
  onDelete,
  extra,
}: {
  onEdit: () => void;
  onDelete: () => void;
  extra?: ReactNode;
}) {
  useI18n();
  return (
    <Dropdown
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("Item actions")}>
          <MoreHorizontal size={17} />
        </Button>
      }
    >
      {extra}
      <>
        <DropdownItem onSelect={onEdit}>
          <Pencil size={15} />
          {t("Edit item")}
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem className="danger" onSelect={onDelete}>
          <Trash2 size={15} />
          {t("Delete item")}
        </DropdownItem>
      </>
    </Dropdown>
  );
}
/** A client or supplier, with their logo once their profile has a website. */
export function PartyAvatar({
  name,
  profileId,
}: {
  name: string;
  profileId?: unknown;
}) {
  const image = useProfileLogo()({ profileId, name });
  return <Avatar name={name} tone="party" image={image} />;
}
export function TransactionIcon({ entry }: { entry: Entry }) {
  useI18n();
  const name = String(entry.data.counterparty || ""),
    { profileId } = entry.data;
  if (useProfileLogo()({ profileId, name }))
    return <PartyAvatar name={name || entry.title} profileId={profileId} />;
  return (
    <span
      className={cn(
        "transaction-icon",
        entry.amount > 0 && "transaction-income",
      )}
    >
      {entry.amount > 0 ? (
        <ArrowDownLeft size={17} />
      ) : (
        <ArrowUpRight size={17} />
      )}
    </span>
  );
}
export function CheckButton({
  checked,
  label,
  onClick,
  disabled,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  useI18n();
  return (
    <Checkbox
      className={cn("check-button", checked && "checked")}
      aria-label={t(label)}
      checked={checked}
      onCheckedChange={onClick}
      disabled={disabled}
    />
  );
}
export function FileIcon({ name }: { name: string }) {
  useI18n();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "file-icon",
        /\.xlsx?$|\.csv$/i.test(name)
          ? "file-sheet"
          : /\.pdf$/i.test(name)
            ? "file-pdf"
            : "",
      )}
    >
      <FileText size={21} />
      <span>
        {name.split(".").length > 1
          ? name.split(".").at(-1)?.slice(0, 4).toUpperCase()
          : t("FILE")}
      </span>
    </span>
  );
}

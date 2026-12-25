import { errorMessage } from "@/lib/i18n";
import { t, plural, useI18n } from "@/lib/i18n/react";
import { canEditRecords } from "@/lib/permissions";
import { SearchInput } from "./ui/search-input";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownUp,
  ArrowUpRight,
  ArrowRight,
  Bell,
  Building2,
  CalendarArrowDown,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronsUpDown,
  CircleHelp,
  Command,
  Download,
  FileText,
  FolderClosed,
  GitBranch,
  LayoutDashboard,
  Landmark,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Plus,
  Repeat,
  Search,
  Settings2,
  Sprout,
  StickyNote,
  TrendingUp,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { WorkspaceContext } from "@/lib/workspace-context";
import { cn, today } from "@/lib/utils";
import type { Entry, EntryInput, Kind, Page, Workspace } from "@/lib/types";
import { Avatar, Empty, Loading, Logo } from "./common";
import { PageArrival } from "./page-arrival";
import { invoiceStatus } from "@/lib/invoices";
import { Halftone } from "./halftone";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import {
  Dropdown,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
} from "./ui/dropdown-menu";
import { CompanyDialog } from "./company-dialog";
import { CompanyAvatar } from "./company-logo";
import { QuickAddMenu, Shortcut } from "./quick-add-menu";
import { QUICK_ACTIONS } from "@/lib/quick-actions";
import { useSidebar } from "@/hooks/use-sidebar";
import { useWorkspaceHotkeys } from "@/hooks/use-workspace-hotkeys";
import { RecordEditor } from "./record-editor";
import { InvoiceDetail } from "./invoice-detail";
import { ExportDialog } from "./export-dialog";
import { Overview } from "./overview";
import { Transactions } from "./transactions";
import { Invoices } from "./invoices";
import { Cash } from "./cash";
import { Bills } from "./bills";
import { Upcoming } from "./upcoming";
import { Revenue } from "./revenue";
import { Spending } from "./spending";
import { MonthEnd } from "./close";
import { Deadlines } from "./deadlines";
import { RuleDialog, type RuleOffer } from "./rule-dialog";
import { findRule } from "@/lib/classification";
import { Calendar } from "./calendar";
import { Documents } from "./documents";
import { Notes } from "./notes";
import { Contacts } from "./contacts";
import { Reports } from "./reports";
import { Settings } from "./settings";

/**
 * The sidebar shows one link for each section; its pages sit side by side in the top bar.
 * `title` heads the page when its short label needs the full name.
 */
const sections = [
  [{ page: "overview", label: "Overview", icon: LayoutDashboard }],
  [{ page: "transactions", label: "Transactions", icon: ArrowDownUp }],
  [{ page: "invoices", label: "Invoices", icon: FileText }],
  [
    { page: "cash", label: "Cash", icon: Landmark },
    {
      page: "upcoming",
      label: "Upcoming",
      title: "Upcoming money",
      icon: CalendarArrowDown,
    },
    {
      page: "bills",
      label: "Repeating",
      title: "Repeating payments",
      icon: Repeat,
    },
    { page: "spending", label: "Spending", icon: Wallet },
  ],
  [
    { page: "reports", label: "Reports", icon: TrendingUp },
    {
      page: "revenue",
      label: "Revenue",
      title: "Recurring revenue",
      icon: Sprout,
    },
    { page: "close", label: "Month end", icon: Lock },
  ],
  [
    { page: "calendar", label: "Calendar", icon: CalendarDays },
    { page: "deadlines", label: "Deadlines", icon: CalendarClock },
  ],
  [
    { page: "documents", label: "Documents", icon: FolderClosed },
    { page: "notes", label: "Notes", icon: StickyNote },
  ],
  [{ page: "contacts", label: "Contacts", icon: Users }],
] as const satisfies readonly (readonly {
  page: Page;
  label: string;
  title?: string;
  icon: LucideIcon;
}[])[];
const navigation = sections.flat();
function pageTitle(page: Page) {
  const item = navigation.find((item) => item.page === page);
  if (!item) return "Settings";
  return "title" in item ? item.title : item.label;
}
const kindPage: Record<Kind, Page> = {
  transaction: "transactions",
  invoice: "invoices",
  event: "calendar",
  document: "documents",
  note: "notes",
  contact: "contacts",
};

async function loadWorkspace(companyId?: string): Promise<Workspace> {
  let workspace: Workspace;
  try {
    workspace = await api<Workspace>("workspace", undefined, companyId);
  } catch (error) {
    const status = (error as { status: number }).status;
    if (status === 403) return api<Workspace>("workspace");
    if (status !== 401) throw error;
    const invitation = new URLSearchParams(window.location.search).get(
      "invite",
    );
    if (invitation) {
      window.location.href = `/auth?invite=${encodeURIComponent(invitation)}`;
      throw new Error(t("Sign in to accept your invitation."));
    }
    if (localStorage.getItem("evora:signed-in")) {
      window.location.href = "/auth";
      throw new Error(t("Your session has expired. Please sign in again."));
    }
    const result = await authClient.signIn.anonymous();
    if (result.error)
      throw new Error(
        result.error.message || t("Unable to open the demo workspace."),
      );
    await api("demo", { method: "POST" });
    workspace = await api<Workspace>("workspace");
  }
  if (workspace.user.isAnonymous && !workspace.companies.length) {
    await api("demo", { method: "POST" });
    return api<Workspace>("workspace");
  }
  return workspace;
}

export function WorkspaceApp({ page = "overview" }: { page?: Page }) {
  useI18n();
  const navigate = useNavigate(),
    client = useQueryClient(),
    [companyId, setCompanyId] = useState(
      () => localStorage.getItem("evora:company") || undefined,
    );
  const { collapsed, toggleSidebar, mobileNav, setMobileNav } = useSidebar();
  const [searchOpen, setSearchOpen] = useState(false),
    [search, setSearch] = useState(""),
    [help, setHelp] = useState(false),
    [companyDialog, setCompanyDialog] = useState(false);
  const [editor, setEditor] = useState<{
      kind: Kind;
      entry?: Entry;
      defaults?: Partial<EntryInput>;
    } | null>(null),
    [invoice, setInvoice] = useState<Entry | null>(null),
    [deleting, setDeleting] = useState<Entry | null>(null),
    [deleteBusy, setDeleteBusy] = useState(false);
  const [ruleOffer, setRuleOffer] = useState<RuleOffer | null>(null);
  const [exportOptions, setExportOptions] = useState<{
    kind: string;
    from: string;
    to: string;
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    invitationHandled = useRef(false),
    uploadDate = useRef<string | undefined>(undefined);
  const query = useQuery({
    queryKey: ["workspace", companyId],
    queryFn: () => loadWorkspace(companyId),
    retry: false,
  });
  const workspace = query.data;
  const reload = async () => {
    await client.invalidateQueries({ queryKey: ["workspace"] });
  };
  const switchCompany = (id: string) => {
    localStorage.setItem("evora:company", id);
    setCompanyId(id);
    setMobileNav(false);
    setEditor(null);
    setInvoice(null);
    setDeleting(null);
    setExportOptions(null);
    setRuleOffer(null);
  };
  useEffect(() => {
    setMobileNav(false);
  }, [page]);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  useEffect(() => {
    if (!workspace || invitationHandled.current) return;
    const token = new URLSearchParams(window.location.search).get("invite");
    if (token && workspace.user.isAnonymous) {
      window.location.href = `/auth?invite=${encodeURIComponent(token)}`;
      return;
    }
    if (token) {
      invitationHandled.current = true;
      api<{ companyId: string }>("invitations/accept", {
        method: "POST",
        body: JSON.stringify({ token }),
      })
        .then(async (result) => {
          switchCompany(result.companyId);
          await reload();
          window.history.replaceState({}, "", window.location.pathname);
          toast.success(t("You’ve joined the company."));
        })
        .catch((e) => toast.error(e.message, { duration: Infinity }));
    }
  }, [workspace?.user.id]);
  useEffect(() => {
    if (workspace && !workspace.user.isAnonymous)
      localStorage.setItem("evora:signed-in", "1");
  }, [workspace?.user.id, workspace?.user.isAnonymous]);
  const canEdit = Boolean(canEditRecords(workspace?.company?.role));
  const refreshLogo = async (profileId: string) => {
    try {
      const { found, website } = await api<{ found: boolean; website: string }>(
        `entries/${profileId}/logo`,
        { method: "POST" },
        workspace!.company!.id,
      );
      const host = new URL(website).hostname;
      if (found) {
        await reload();
        toast.success(t("Logo updated from {website}.", { website: host }));
      } else
        toast.info(t("No usable logo found on {website}.", { website: host }));
    } catch (error) {
      toast.error(errorMessage((error as Error).message));
    }
  };
  const saveEntry = async (entry: EntryInput, id?: string) => {
    try {
      const { logoFor } = await api<{ logoFor?: string }>(
        id ? `entries/${id}` : "entries",
        { method: id ? "PUT" : "POST", body: JSON.stringify(entry) },
        workspace!.company!.id,
      );
      await reload();
      toast.success(
        id
          ? t("Changes saved.")
          : entry.kind === "event"
            ? t("Reminder added to your calendar.")
            : t(
                (
                  {
                    transaction: "Transaction added.",
                    invoice: "Invoice added.",
                    event: "Reminder added to your calendar.",
                    note: "Note added.",
                    contact: "Contact added.",
                    document: "Document added.",
                  } as const
                )[entry.kind],
              ),
      );
      // The record is saved already, so a slow website holds nothing up.
      if (logoFor) void refreshLogo(logoFor);
    } catch (e) {
      throw e;
    }
  };
  const offerRule = (offer: RuleOffer) => {
    const rule = findRule(offer.supplier, workspace!.rules);
    if (
      offer.scope !== "unclear" &&
      (rule?.scope !== offer.scope || rule.category !== offer.category)
    )
      setRuleOffer(offer);
  };
  const openEntry = (entry: Entry) => {
    if (entry.kind === "document") {
      const a = document.createElement("a");
      a.href = `/api/entries/${entry.id}/download?company=${workspace!.company!.id}`;
      a.download = entry.title;
      a.click();
      return;
    }
    if (entry.kind === "invoice") setInvoice(entry);
    else setEditor({ kind: entry.kind, entry });
  };
  const createEntry = (kind: Kind, defaults?: Partial<EntryInput>) => {
    if (canEdit) setEditor({ kind, defaults });
  };
  const quickAdd = (kind: Kind, date?: string) => {
    if (!canEdit || !workspace?.company) return;
    if (kind === "document") {
      uploadDate.current = date;
      fileInput.current?.click();
    } else createEntry(kind, date ? { date } : undefined);
  };
  useWorkspaceHotkeys({
    enabled: canEdit && Boolean(workspace?.company),
    scope: workspace?.company?.id,
    onAction: quickAdd,
  });
  const uploadFiles = async (
    files: File[],
    folder = "Company",
    date?: string,
  ) => {
    if (!files.length) return;
    const toastId = toast.loading(
      t("Uploading {value0}…", {
        value0:
          files.length === 1
            ? files[0].name
            : plural(files.length, "{count} file", "{count} files"),
      }),
    );
    let uploaded = 0;
    try {
      for (const file of files) {
        if (file.size > 20 * 1048576)
          throw new Error(
            t("{value0} is larger than 20 MB.", { value0: file.name }),
          );
        const form = new FormData();
        form.append("file", file);
        form.append("folder", folder);
        if (date) form.append("date", date);
        await api(
          "upload",
          { method: "POST", body: form },
          workspace!.company!.id,
        );
        uploaded++;
      }
      await reload();
      toast.success(
        plural(uploaded, "{count} file uploaded.", "{count} files uploaded."),
        { id: toastId },
      );
    } catch (e) {
      await reload();
      toast.error(
        `${(e as Error).message}${uploaded ? " " + plural(uploaded, "{count} file uploaded.", "{count} files uploaded.") : ""}`,
        { id: toastId, duration: Infinity },
      );
    }
  };
  const signOut = async () => {
    await authClient.signOut();
    client.clear();
    localStorage.removeItem("evora:company");
    window.location.href = "/auth";
  };
  if (query.isPending) return <Loading />;
  if (query.error || !workspace)
    return (
      <div className="app-loading">
        <Logo />
        <h1>{t("Unable to load your workspace")}</h1>
        <p>{query.error?.message || t("Please try again.")}</p>
        <Button onClick={() => query.refetch()}>{t("Try again")}</Button>
        <a href="/auth">{t("Sign in to Evora")}</a>
      </div>
    );
  const overdueCount = workspace.entries.filter(
    (e) => e.kind === "invoice" && invoiceStatus(e) === "overdue",
  ).length;
  const notifications = workspace.entries
    .filter(
      (e) =>
        (e.kind === "invoice" && invoiceStatus(e) === "overdue") ||
        (e.kind === "event" &&
          e.status === "pending" &&
          e.date <= formatFutureDate(7)),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const searchResults = search.trim()
    ? workspace.entries
        .filter((e) =>
          `${e.title} ${e.category} ${t(e.category)} ${t(e.kind)} ${JSON.stringify(e.data)}`
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .slice(0, 12)
    : [];
  const section = sections.find((pages) => pages.some((p) => p.page === page));
  const views = {
      overview: Overview,
      transactions: Transactions,
      invoices: Invoices,
      cash: Cash,
      upcoming: Upcoming,
      bills: Bills,
      revenue: Revenue,
      spending: Spending,
      close: MonthEnd,
      deadlines: Deadlines,
      calendar: Calendar,
      documents: Documents,
      notes: Notes,
      contacts: Contacts,
      reports: Reports,
      settings: Settings,
    },
    View = views[page];
  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        switchCompany,
        saveEntry,
        refreshLogo,
        deleteEntry: setDeleting,
        openEntry,
        editEntry: (e) => setEditor({ kind: e.kind, entry: e }),
        createEntry,
        offerRule,
        quickAdd,
        exportData: (kind = "all", from = "", to = "") =>
          setExportOptions({ kind, from, to }),
        uploadFiles,
        chooseFiles: () => {
          uploadDate.current = undefined;
          fileInput.current?.click();
        },
        reload,
        canEdit,
      }}
    >
      <a className="skip-link" href="#main-content">
        {t("Skip to content")}
      </a>
      <div className={cn("app-shell", collapsed && "sidebar-collapsed")}>
        {mobileNav && (
          <button
            className="mobile-nav-backdrop"
            aria-label={t("Close navigation")}
            onClick={() => setMobileNav(false)}
          />
        )}
        <aside
          id="workspace-sidebar"
          className={cn("sidebar", mobileNav && "sidebar-open")}
          aria-label={t("Main navigation")}
          role={mobileNav ? "dialog" : undefined}
          aria-modal={mobileNav || undefined}
        >
          <div className="sidebar-header">
            <Dropdown
              align="start"
              className="company-dropdown"
              trigger={
                <button
                  className="company-switcher"
                  aria-label={t("Switch company")}
                  title={workspace.company?.name || t("Switch company")}
                >
                  <CompanyAvatar
                    company={workspace.company}
                    className="company-monogram"
                  />
                  <span>
                    <strong>
                      {workspace.company?.name || t("Your company")}
                    </strong>
                  </span>
                  <ChevronsUpDown size={14} />
                </button>
              }
            >
              <DropdownLabel>{t("Your companies")}</DropdownLabel>
              {workspace.companies.map((c) => (
                <DropdownItem key={c.id} onSelect={() => switchCompany(c.id)}>
                  <CompanyAvatar
                    company={c}
                    className="company-mini-monogram"
                  />
                  {c.name}
                  {c.id === workspace.company?.id && (
                    <Check size={15} className="ml-auto" />
                  )}
                </DropdownItem>
              ))}
              <DropdownSeparator />
              <DropdownItem onSelect={() => setCompanyDialog(true)}>
                <Plus size={16} />
                {t("Add a company")}
              </DropdownItem>
            </Dropdown>
            <Button
              className="mobile-close"
              variant="ghost"
              size="icon"
              aria-label={t("Close navigation")}
              onClick={() => setMobileNav(false)}
            >
              <X size={18} />
            </Button>
          </div>
          <nav className="sidebar-navigation">
            {sections.map((pages) => {
              const item = pages[0],
                active = pages.some((p) => p.page === page);
              return (
                <Link
                  key={item.page}
                  to={item.page === "overview" ? "/" : "/$page"}
                  params={item.page === "overview" ? {} : { page: item.page }}
                  className={cn("nav-item", active && "active")}
                  aria-label={t(item.label)}
                  title={t(item.label)}
                  aria-current={
                    page === item.page ? "page" : active ? "true" : undefined
                  }
                >
                  <item.icon size={14} />
                  <span>{t(item.label)}</span>
                  {item.page === "invoices" && overdueCount > 0 && (
                    <span className="nav-count">{overdueCount}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="sidebar-bottom">
            {workspace.user.isAnonymous && (
              <div className="demo-callout">
                <strong>{t("A little less admin.")}</strong>
                <a href="/auth">
                  {t("Make it your workspace")}
                  <ArrowUpRight size={13} />
                </a>
              </div>
            )}
            <div className="sidebar-user">
              <Dropdown
                align="start"
                trigger={
                  <button
                    className="user-menu-button"
                    aria-label={t("Account menu")}
                    title={workspace.user.name}
                  >
                    <Avatar
                      name={workspace.user.name}
                      image={workspace.user.image}
                    />
                    <span>
                      <strong>{workspace.user.name}</strong>
                      <small>
                        {workspace.user.isAnonymous
                          ? t("Exploring Evora")
                          : workspace.user.email}
                      </small>
                    </span>
                    <ChevronsUpDown size={14} />
                  </button>
                }
              >
                <DropdownLabel>
                  {workspace.user.isAnonymous
                    ? t("Explore your workspace")
                    : workspace.user.email}
                </DropdownLabel>
                {workspace.user.isAnonymous && (
                  <DropdownItem
                    onSelect={() => {
                      window.location.href = "/auth";
                    }}
                  >
                    <Plus size={15} />
                    {t("Create your account")}
                  </DropdownItem>
                )}
                <DropdownItem
                  onSelect={() =>
                    navigate({ to: "/$page", params: { page: "settings" } })
                  }
                >
                  <Settings2 size={15} />
                  {t("Settings")}
                </DropdownItem>
                <DropdownItem
                  onSelect={() => {
                    setMobileNav(false);
                    setHelp(true);
                  }}
                >
                  <CircleHelp size={15} />
                  {t("Help & shortcuts")}
                </DropdownItem>
                <DropdownSeparator />
                <DropdownItem onSelect={signOut}>
                  <LogOut size={15} />
                  {workspace.user.isAnonymous
                    ? t("Sign in to your account")
                    : t("Sign out")}
                </DropdownItem>
              </Dropdown>
            </div>
          </div>
        </aside>
        <div className="main-shell" inert={mobileNav}>
          <header className="topbar">
            <div className="topbar-lead">
              <Button
                className="mobile-menu"
                variant="ghost"
                size="icon"
                aria-label={t("Open navigation")}
                onClick={() => setMobileNav(true)}
              >
                <Menu size={19} />
              </Button>
              <Button
                className="sidebar-toggle"
                variant="ghost"
                size="icon"
                aria-label={
                  collapsed ? t("Expand sidebar") : t("Collapse sidebar")
                }
                title={`${collapsed ? t("Expand sidebar") : t("Collapse sidebar")} · ⌘ B`}
                aria-keyshortcuts="Meta+B Control+B"
                aria-expanded={!collapsed}
                aria-controls="workspace-sidebar"
                onClick={toggleSidebar}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect
                    x="2.25"
                    y="3.25"
                    width="15.5"
                    height="13.5"
                    rx="4"
                    stroke="currentColor"
                  />
                  <rect
                    className="sidebar-rail"
                    x="5"
                    y="6"
                    width="3"
                    height="8"
                    rx="1.5"
                    fill="currentColor"
                  />
                </svg>
              </Button>
              {workspace.company && (
                <h1 className="topbar-title">{t(pageTitle(page))}</h1>
              )}
              {section && section.length > 1 && (
                <nav className="section-nav" aria-label={t(section[0].label)}>
                  {section.map((item) => (
                    <Link
                      key={item.page}
                      to="/$page"
                      params={{ page: item.page }}
                      aria-current={page === item.page ? "page" : undefined}
                    >
                      {t(item.label)}
                    </Link>
                  ))}
                </nav>
              )}
            </div>
            <div className="topbar-actions">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSearchOpen(true)}
                aria-label={t("Search workspace")}
              >
                <Search size={18} />
              </Button>
              <Dropdown
                className="notifications-dropdown"
                trigger={
                  <Button
                    className="notification-button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("Notifications, {value0} items", {
                      value0: notifications.length,
                    })}
                  >
                    <Bell size={18} />
                    {notifications.length > 0 && <i />}
                  </Button>
                }
              >
                <DropdownLabel>{t("On your radar")}</DropdownLabel>
                {notifications.slice(0, 6).map((e) => (
                  <DropdownItem key={e.id} onSelect={() => openEntry(e)}>
                    <span
                      className={cn(
                        "notification-icon",
                        e.kind === "invoice" && "warning",
                      )}
                    >
                      {e.kind === "invoice" ? (
                        <FileText size={16} />
                      ) : (
                        <CalendarDays size={16} />
                      )}
                    </span>
                    <span>
                      <strong>{e.title}</strong>
                      <small>
                        {e.kind === "invoice"
                          ? t("Invoice overdue")
                          : e.date < today()
                            ? t("Reminder overdue")
                            : t("Upcoming reminder")}{" "}
                        · {e.date}
                      </small>
                    </span>
                  </DropdownItem>
                ))}
                {!notifications.length && (
                  <span className="dropdown-empty">
                    {t("You’re all caught up.")}
                  </span>
                )}
                <DropdownSeparator />
                <DropdownItem
                  onSelect={() =>
                    navigate({ to: "/$page", params: { page: "calendar" } })
                  }
                >
                  <CalendarDays size={15} />
                  {t("Open your calendar")}
                </DropdownItem>
              </Dropdown>
              <QuickAddMenu />
            </div>
          </header>
          <main id="main-content" className="main-content">
            {workspace.company ? (
              <PageArrival path={page} scope={workspace.company.id}>
                <View />
              </PageArrival>
            ) : (
              <div className="app-loading">
                <Halftone className="loading-tree" />
                <h1>{t("Your next chapter starts here.")}</h1>
                <p>{t("Create your first company to get started.")}</p>
              </div>
            )}
          </main>
        </div>
      </div>
      <input
        type="file"
        multiple
        ref={fileInput}
        className="sr-only"
        aria-label={t("Upload company documents")}
        tabIndex={-1}
        onChange={(e) => {
          uploadFiles(
            Array.from(e.target.files || []),
            "Company",
            uploadDate.current,
          );
          uploadDate.current = undefined;
          e.target.value = "";
        }}
      />
      {(companyDialog ||
        (!workspace.company &&
          !new URLSearchParams(
            typeof window !== "undefined" ? window.location.search : "",
          ).has("invite"))) && (
        <CompanyDialog
          required={!workspace.company}
          onClose={() => setCompanyDialog(false)}
          onCreated={(id) => {
            switchCompany(id);
            setCompanyDialog(false);
            reload();
          }}
        />
      )}
      {editor && (
        <RecordEditor
          key={editor.entry?.id || editor.kind}
          {...editor}
          onClose={() => setEditor(null)}
        />
      )}
      {invoice && (
        <InvoiceDetail
          entry={workspace.entries.find((e) => e.id === invoice.id) || invoice}
          onClose={() => setInvoice(null)}
          onEdit={() => {
            setEditor({ kind: "invoice", entry: invoice });
            setInvoice(null);
          }}
        />
      )}
      {ruleOffer && (
        <RuleDialog {...ruleOffer} onClose={() => setRuleOffer(null)} />
      )}
      {exportOptions && (
        <ExportDialog
          open
          onClose={() => setExportOptions(null)}
          workspace={workspace}
          initialKind={exportOptions.kind}
          initialFrom={exportOptions.from}
          initialTo={exportOptions.to}
        />
      )}
      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("Delete this {value0}?", { value0: deleting?.kind || "item" })}
        description={t("This permanently removes the item from this company.")}
      >
        <div className="dialog-body">
          <p className="delete-preview">{deleting?.title}</p>
          {deleting?.kind === "document" && (
            <p className="muted">
              {t("The original file will also be deleted.")}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            {t("Keep item")}
          </Button>
          <Button
            variant="destructive"
            disabled={deleteBusy}
            onClick={async () => {
              if (!deleting) return;
              setDeleteBusy(true);
              try {
                await api(
                  `entries/${deleting.id}`,
                  { method: "DELETE" },
                  workspace.company!.id,
                );
                await reload();
                setDeleting(null);
                toast.success(t("Item deleted."));
              } catch (e) {
                toast.error((e as Error).message, { duration: Infinity });
              } finally {
                setDeleteBusy(false);
              }
            }}
          >
            {deleteBusy && <Loader2 size={15} className="spin" />}
            {t("Delete")} {t(deleting?.kind || "")}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title={t("Find a little clarity")}
        description={t(
          "Search across this company’s finances, documents, notes, and plans.",
        )}
        size="search"
      >
        <div className="dialog-body">
          <SearchInput
            variant="command"
            autoFocus
            placeholder={t("Search your company…")}
            value={search}
            onValueChange={setSearch}
            label={t("Search all company records")}
          />
          <div className="search-results">
            {search.trim() ? (
              searchResults.length ? (
                searchResults.map((entry) => (
                  <button
                    className="search-result"
                    key={entry.id}
                    onClick={() => {
                      setSearchOpen(false);
                      setSearch("");
                      navigate({
                        to: "/$page",
                        params: { page: kindPage[entry.kind] },
                      });
                      openEntry(entry);
                    }}
                  >
                    <span className="search-result-icon">
                      {entry.kind === "note" ? (
                        <StickyNote size={17} />
                      ) : entry.kind === "event" ? (
                        <CalendarDays size={17} />
                      ) : (
                        <FileText size={17} />
                      )}
                    </span>
                    <span>
                      <strong>{entry.title}</strong>
                      <small>
                        {t(entry.kind)} · {t(entry.category)}
                      </small>
                    </span>
                    <ArrowRight size={15} />
                  </button>
                ))
              ) : (
                <Empty
                  title={t("No results for “{value0}”", { value0: search })}
                  description={t(
                    "Try a client name, a document, or a word from a note.",
                  )}
                />
              )
            ) : (
              <>
                <span className="dropdown-label">{t("Go to")}</span>
                {navigation.map((item) => (
                  <button
                    className="search-result"
                    key={item.page}
                    onClick={() => {
                      navigate({ to: "/$page", params: { page: item.page } });
                      setSearchOpen(false);
                    }}
                  >
                    <item.icon size={17} />
                    <span>{t(item.label)}</span>
                    <ArrowRight size={14} />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        <div className="search-footer">
          <span>
            <kbd>{t("esc")}</kbd> {t("to close")}
          </span>
          <span>
            {t("Searching")} {workspace.company?.name}
          </span>
        </div>
      </Dialog>
      <Dialog
        open={help}
        onOpenChange={setHelp}
        title={t("A little help, whenever you need it.")}
        description={t(
          "Evora brings your company’s everyday work into one place.",
        )}
      >
        <div className="dialog-body help-content">
          <div>
            <Command size={19} />
            <span>
              <strong>{t("Find anything")}</strong>
              <p>{t("Press ⌘ K or Ctrl K to search this company.")}</p>
            </span>
            <kbd>⌘ K</kbd>
          </div>
          <div>
            <Building2 size={19} />
            <span>
              <strong>{t("Switch companies")}</strong>
              <p>
                {t(
                  "Select the company name in the sidebar. Each company has its own records, files, and team.",
                )}
              </p>
            </span>
          </div>
          <div>
            <Download size={19} />
            <span>
              <strong>{t("Take your work with you")}</strong>
              <p>
                {t(
                  "Export a period, a collection, or a complete archive from any screen.",
                )}
              </p>
            </span>
          </div>
          <div>
            <GitBranch size={19} />
            <span>
              <strong>{t("Open source. Yours to keep.")}</strong>
              <p>
                {t(
                  "Evora is licensed under AGPL-3.0. Built with TanStack Start, Cloudflare D1 & R2, Tailwind CSS, and shadcn/ui.",
                )}
              </p>
            </span>
          </div>
          <section className="help-shortcuts">
            <h3>{t("Quick add shortcuts")}</h3>
            <p>
              {t(
                "Press N, then the next key. Shortcuts pause while you’re typing.",
              )}
            </p>
            <dl>
              {QUICK_ACTIONS.map((action) => (
                <div key={action.kind}>
                  <dt>{t(action.label)}</dt>
                  <dd>
                    <Shortcut second={action.key} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          {workspace.user.isAnonymous && (
            <p className="demo-help">
              {t(
                "You’re exploring an isolated demo workspace with sample data. Create an account to start your own company.",
              )}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <Button variant="outline" onClick={() => setHelp(false)}>
            {t("Got it")}
          </Button>
        </div>
      </Dialog>
    </WorkspaceContext.Provider>
  );
}
function formatFutureDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

import { errorMessage } from "@/lib/i18n";
import { clientLocale, intlLocale } from "@/lib/i18n";
import { languageOptions, type LanguagePreference } from "@/lib/i18n";
import { t, plural, useI18n } from "@/lib/i18n/react";
import { useTheme, type Theme } from "@/lib/theme";
import { CURRENCIES, FISCAL_MONTH_OPTIONS } from "@/lib/company-options";
import { canManageCompany } from "@/lib/permissions";
import { useEffect, useState } from "react";
import {
  Copy,
  Download,
  Laptop,
  Loader2,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/lib/workspace-context";
import { authClient } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Field, Input, Textarea } from "./ui/input";
import { Select } from "./ui/select";
import { Tabs } from "./ui/tabs";
import { AiAccess } from "./ai-access";
import { Avatar, PageHeader, PanelHeading } from "./common";
import { CompanyLogoUpload } from "./company-logo";
import { companyLogoUrl, companyRequestBody } from "@/lib/company-logo";

export function Settings() {
  const { preference, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState("company");
  return (
    <>
      <PageHeader title={t("Settings")} />
      <section className="panel settings-panel appearance-settings">
        <PanelHeading title={t("Appearance")} />
        <div className="settings-form">
          <Field label={t("Theme")}>
            <Select
              label={t("Theme")}
              value={theme}
              onValueChange={(value) => setTheme(value as Theme)}
              options={[
                { value: "system", label: t("System") },
                { value: "light", label: t("Light") },
                { value: "dark", label: t("Dark") },
              ]}
            />
          </Field>
          <Field label={t("Language")}>
            <Select
              label={t("Language")}
              value={preference}
              onValueChange={(value) =>
                setLanguage(value as LanguagePreference)
              }
              options={languageOptions}
            />
          </Field>
        </div>
      </section>
      <Tabs
        label={t("Settings sections")}
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "company", label: t("Company") },
          { value: "account", label: t("My account") },
          { value: "team", label: t("Team & access") },
          { value: "ai", label: t("AI access") },
          { value: "data", label: t("Data & exports") },
        ]}
      />
      <div
        id="filter-results"
        role="tabpanel"
        aria-label={t("Settings")}
        className="settings-content"
      >
        {tab === "company" ? (
          <CompanySettings />
        ) : tab === "account" ? (
          <AccountSettings />
        ) : tab === "team" ? (
          <TeamSettings />
        ) : tab === "ai" ? (
          <AiAccess />
        ) : (
          <DataSettings />
        )}
      </div>
    </>
  );
}
function CompanySettings() {
  useI18n();
  const { workspace, reload } = useWorkspace(),
    company = workspace.company!,
    [values, setValues] = useState(company),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    canAdmin = canManageCompany(company.role);
  const [logo, setLogo] = useState<File | null>();
  useEffect(() => {
    setValues(company);
    setLogo(undefined);
  }, [company.id]);
  const update = (key: string, value: string | number) =>
    setValues((v) => ({ ...v, [key]: value }));
  return (
    <section className="panel settings-panel">
      <PanelHeading title={t("Company details")} />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(
              "company",
              { method: "PUT", body: companyRequestBody(values, logo) },
              company.id,
            );
            await reload();
            setLogo(undefined);
            toast.success(t("Company details updated."));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={!canAdmin || busy} className="settings-form">
          <div className="company-identity">
            <div>
              <h3>{company.name}</h3>
              <p>{company.industry}</p>
            </div>
            <span className="category-badge">{t(company.role)}</span>
          </div>
          <CompanyLogoUpload
            name={values.name}
            currentUrl={companyLogoUrl(company)}
            file={logo}
            onChange={setLogo}
            disabled={!canAdmin || busy}
          />
          <div className="form-grid">
            <Field label={t("Company name")}>
              <Input
                required
                minLength={2}
                value={values.name}
                onChange={(e) => update("name", e.target.value)}
              />
            </Field>
            <Field label={t("Industry")}>
              <Input
                value={values.industry}
                onChange={(e) => update("industry", e.target.value)}
              />
            </Field>
          </div>
          <div className="form-grid">
            <Field label={t("Company email")}>
              <Input
                type="email"
                value={values.email}
                onChange={(e) => update("email", e.target.value)}
              />
            </Field>
            <Field label={t("VAT or tax number")}>
              <Input
                value={values.taxId}
                onChange={(e) => update("taxId", e.target.value)}
              />
            </Field>
          </div>
          <Field label={t("Registered address")}>
            <Textarea
              rows={3}
              value={values.address}
              onChange={(e) => update("address", e.target.value)}
            />
          </Field>
          <div className="form-grid">
            <Field label={t("Country")}>
              <Input
                required
                value={values.country}
                onChange={(e) => update("country", e.target.value)}
              />
            </Field>
            <Field
              label={t("Currency")}
              hint={t("Currency is fixed once financial records exist.")}
            >
              <Select
                label={t("Company currency")}
                value={values.currency}
                onValueChange={(v) => update("currency", v)}
                options={CURRENCIES}
              />
            </Field>
          </div>
          <Field label={t("Financial year starts in")}>
            <Select
              label={t("Financial year start")}
              value={String(values.fiscalMonth)}
              onValueChange={(v) => update("fiscalMonth", Number(v))}
              options={FISCAL_MONTH_OPTIONS}
            />
          </Field>
          {error && (
            <p role="alert" className="form-error">
              {errorMessage(error)}
            </p>
          )}
          <div className="settings-save">
            <Button disabled={busy || !canAdmin} type="submit">
              {busy && <Loader2 className="spin" size={15} />}
              {t("Save company details")}
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
function AccountSettings() {
  useI18n();
  const { workspace, reload } = useWorkspace(),
    [name, setName] = useState(workspace.user.name),
    [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<
      {
        token: string;
        userAgent?: string | null;
        createdAt: Date;
        expiresAt: Date;
      }[]
    >([]),
    session = authClient.useSession();
  const loadSessions = async () => {
    const result = await authClient.listSessions();
    if (result.data) setSessions(result.data);
  };
  useEffect(() => {
    if (!workspace.user.isAnonymous) loadSessions();
  }, []);
  return (
    <div className="settings-stack">
      <section className="panel settings-panel">
        <PanelHeading title={t("Your profile")} />
        <form
          className="settings-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const result = await authClient.updateUser({ name });
            setBusy(false);
            if (result.error)
              toast.error(result.error.message, { duration: Infinity });
            else {
              await reload();
              toast.success(t("Profile updated."));
            }
          }}
        >
          <div className="profile-identity">
            <Avatar name={name} />
            <div>
              <strong>{workspace.user.name}</strong>
              <p>
                {workspace.user.isAnonymous
                  ? t("Demo account")
                  : workspace.user.email}
              </p>
            </div>
          </div>
          <Field label={t("Full name")}>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          </Field>
          {!workspace.user.isAnonymous && (
            <Field label={t("Email")}>
              <Input value={workspace.user.email} disabled />
            </Field>
          )}
          <div className="settings-save">
            <Button disabled={busy}>{t("Save profile")}</Button>
          </div>
        </form>
      </section>
      {workspace.user.isAnonymous ? (
        <section className="panel account-callout">
          <ShieldCheck size={25} />
          <div>
            <h2>{t("A workspace of your own.")}</h2>
            <p>
              {t(
                "Create an account to securely manage your company, invite your team, and make a fresh start.",
              )}
            </p>
            <Button asChild>
              <a href="/auth?mode=signup">{t("Create your account")}</a>
            </Button>
          </div>
        </section>
      ) : (
        <>
          <section className="panel settings-panel">
            <PanelHeading title={t("Active sessions")} />
            <div className="session-list">
              {sessions.map((s) => (
                <div className="session-item" key={s.token}>
                  <Laptop size={20} />
                  <div>
                    <strong>
                      {s.userAgent?.includes("Mobile")
                        ? t("Mobile browser")
                        : t("Desktop browser")}
                    </strong>
                    <small>
                      {t("Signed in")}{" "}
                      {new Date(s.createdAt).toLocaleDateString(
                        intlLocale(clientLocale()),
                      )}
                    </small>
                  </div>
                  {s.token === session.data?.session.token ? (
                    <span className="category-badge">{t("This device")}</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await authClient.revokeSession({ token: s.token });
                        loadSessions();
                        toast.success(t("Session signed out."));
                      }}
                    >
                      {t("Sign out")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
function TeamSettings() {
  useI18n();
  const { workspace, reload } = useWorkspace(),
    [invite, setInvite] = useState(false),
    [email, setEmail] = useState(""),
    [role, setRole] = useState("member"),
    [busy, setBusy] = useState(false),
    [link, setLink] = useState(""),
    [error, setError] = useState("");
  const canAdmin = canManageCompany(workspace.company!.role);
  return (
    <>
      <section className="panel settings-panel">
        <PanelHeading
          title={t("A good team makes all the difference.")}
          action={
            <Button
              size="sm"
              variant="outline"
              disabled={!canAdmin || workspace.user.isAnonymous}
              onClick={() => {
                setInvite(true);
                setLink("");
                setError("");
              }}
            >
              <UserPlus size={15} />
              {t("Invite someone")}
            </Button>
          }
        />
        <div className="team-members">
          {workspace.members.map((m) => (
            <div className="team-member" key={m.id}>
              <Avatar name={m.name} />
              <div>
                <strong>
                  {m.name}
                  {m.email === workspace.user.email && (
                    <span className="muted"> {t("(you)")}</span>
                  )}
                </strong>
                <small>
                  {workspace.user.isAnonymous ? t("Demo account") : m.email}
                </small>
              </div>
              {m.role === "owner" || !canAdmin ? (
                <span className="category-badge">{t(m.role)}</span>
              ) : (
                <Select
                  label={t("Role for {value0}", { value0: m.name })}
                  value={t(m.role)}
                  onValueChange={async (value) => {
                    try {
                      await api(
                        `members/${m.id}`,
                        {
                          method: "PUT",
                          body: JSON.stringify({ role: value }),
                        },
                        workspace.company!.id,
                      );
                      await reload();
                      toast.success(t("Role updated."));
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                  options={["admin", "member", "viewer"]}
                />
              )}
              {canAdmin &&
                m.role !== "owner" &&
                m.email !== workspace.user.email && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          t("Remove {value0} from this company?", {
                            value0: m.name,
                          }),
                        )
                      )
                        return;
                      try {
                        await api(
                          `members/${m.id}`,
                          { method: "DELETE" },
                          workspace.company!.id,
                        );
                        await reload();
                        toast.success(t("Team member removed."));
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    {t("Remove")}
                  </Button>
                )}
            </div>
          ))}
        </div>
        {workspace.user.isAnonymous && (
          <p className="settings-inline-note">
            {t("Create an account to invite your team to your own workspace.")}
          </p>
        )}
      </section>
      <section className="panel roles-panel">
        <h2>{t("The right level of access.")}</h2>
        <div>
          <span>
            <strong>{t("Owner")}</strong>
            <p>{t("Manages all company data, settings, and team members.")}</p>
          </span>
          <span>
            <strong>{t("Admin")}</strong>
            <p>{t("Manages records, company details, and team access.")}</p>
          </span>
          <span>
            <strong>{t("Member")}</strong>
            <p>{t("Creates and edits company records and documents.")}</p>
          </span>
          <span>
            <strong>{t("Viewer")}</strong>
            <p>{t("Views and exports records without changing them.")}</p>
          </span>
        </div>
      </section>
      <Dialog
        open={invite}
        onOpenChange={setInvite}
        title={
          link
            ? t("An invitation, ready to share.")
            : t("Good work is better together.")
        }
        description={
          link
            ? t(
                "An invitation has been prepared for {value0}. It expires in 7 days.",
                { value0: email },
              )
            : t("Invite someone to {value0}.", {
                value0: workspace.company?.name,
              })
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const result = await api<{ url: string }>(
                "invitations",
                { method: "POST", body: JSON.stringify({ email, role }) },
                workspace.company!.id,
              );
              setLink(result.url);
              toast.success(t("Invitation link created."));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="dialog-body">
            {link ? (
              <>
                <Field label={t("Invitation link")}>
                  <Input
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </Field>
                <p className="muted">
                  {t(
                    "Share this link with your teammate. Only someone signed in with the verified email address {email} can accept it.",
                    { email },
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      toast.success(t("Invitation link copied."));
                    } catch {
                      setError(
                        t(
                          "Unable to copy the link. Select it above and copy it manually.",
                        ),
                      );
                    }
                  }}
                >
                  <Copy size={15} />
                  {t("Copy invitation link")}
                </Button>
              </>
            ) : (
              <>
                <Field label={t("Email address")}>
                  <Input
                    autoFocus
                    type="email"
                    required
                    placeholder={t("name@company.com")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <Field label={t("Role")}>
                  <Select
                    label={t("Invitation role")}
                    value={role}
                    onValueChange={setRole}
                    options={[
                      {
                        value: "admin",
                        label: t("Admin · manage company and team"),
                      },
                      {
                        value: "member",
                        label: t("Member · create and edit records"),
                      },
                      {
                        value: "viewer",
                        label: t("Viewer · view and export records"),
                      },
                    ]}
                  />
                </Field>
                <p className="field-hint">
                  {t(
                    "Create a link and share it with your teammate. Their Google or GitHub account must use this email address.",
                  )}
                </p>
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {errorMessage(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInvite(false)}
            >
              {link ? t("Done") : t("Cancel")}
            </Button>
            {!link && (
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 size={15} className="spin" />}
                {t("Create invitation")}
              </Button>
            )}
          </div>
        </form>
      </Dialog>
    </>
  );
}
function DataSettings() {
  useI18n();
  const { workspace, exportData } = useWorkspace();
  return (
    <div className="settings-stack">
      <section className="panel settings-panel">
        <PanelHeading title={t("Your data belongs to you.")} />
        <div className="settings-form">
          <div className="data-export-summary">
            <Download size={29} />
            <div>
              <strong>
                {plural(
                  workspace.entries.length,
                  "{count} record",
                  "{count} records",
                )}
              </strong>
              <p>
                {t(
                  "Across your finances, documents, notes, contacts, and calendar.",
                )}
              </p>
            </div>
          </div>
          <Button onClick={() => exportData()}>
            <Download size={16} />
            {t("Export company data")}
          </Button>
        </div>
      </section>
      <section className="panel roles-panel">
        <h2>{t("Everything travels with you.")}</h2>
        <div>
          <span>
            <strong>{t("Excel & CSV")}</strong>
            <p>
              {t(
                "Open your financial records in the spreadsheet app you prefer.",
              )}
            </p>
          </span>
          <span>
            <strong>{t("Original files & PDFs")}</strong>
            <p>
              {t(
                "A complete archive includes original documents and generated invoice PDFs.",
              )}
            </p>
          </span>
          <span>
            <strong>{t("Markdown & JSON")}</strong>
            <p>
              {t(
                "Your notes and structured records stay readable and portable.",
              )}
            </p>
          </span>
          <span>
            <strong>{t("Calendar")}</strong>
            <p>
              {t(
                "Bring reminders and invoice due dates into any calendar with an .ics export.",
              )}
            </p>
          </span>
        </div>
      </section>
    </div>
  );
}

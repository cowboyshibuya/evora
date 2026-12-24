import { errorMessage } from "@/lib/i18n";
import { t, useI18n } from "@/lib/i18n/react";
import {
  CURRENCIES,
  FISCAL_MONTH_OPTIONS,
  COMPANY_INDUSTRIES,
} from "@/lib/company-options";
import { useState } from "react";
import { Building2, Check, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/input";
import { Select } from "./ui/select";
import { CompanyLogoUpload } from "./company-logo";
import { companyRequestBody } from "@/lib/company-logo";

export function CompanyDialog({
  onClose,
  onCreated,
  required = false,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  required?: boolean;
}) {
  useI18n();
  const [step, setStep] = useState(1),
    [name, setName] = useState(""),
    [industry, setIndustry] = useState("Design & technology"),
    [country, setCountry] = useState("Belgium"),
    [currency, setCurrency] = useState("EUR"),
    [email, setEmail] = useState(""),
    [taxId, setTaxId] = useState(""),
    [fiscalMonth, setFiscalMonth] = useState("1"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) return setStep(2);
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>("companies", {
        method: "POST",
        body: companyRequestBody(
          {
            name,
            industry,
            country,
            currency,
            email,
            taxId,
            fiscalMonth: Number(fiscalMonth),
          },
          logo || undefined,
        ),
      });
      toast.success(
        t("{value0} is ready. Welcome to your workspace.", { value0: name }),
      );
      onCreated(result.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !required && onClose()}
      title={required ? t("A home for your company") : t("Add a company")}
      description={t("Keep everything together. Keep each company separate.")}
    >
      <form onSubmit={submit}>
        <div className="dialog-body">
          <div className="onboarding-steps">
            <span className={step >= 1 ? "active" : ""}>
              <i>{step > 1 ? <Check size={12} /> : "1"}</i>
              {t("Company details")}
            </span>
            <div />
            <span className={step === 2 ? "active" : ""}>
              <i>2</i>
              {t("Make it yours")}
            </span>
          </div>
          {step === 1 ? (
            <>
              <CompanyLogoUpload
                name={name}
                file={logo}
                onChange={setLogo}
                disabled={busy}
              />
              <Field label={t("Company name")}>
                <Input
                  autoFocus
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("e.g. Studio North")}
                />
              </Field>
              <Field label={t("Industry")}>
                <Select
                  label={t("Company industry")}
                  value={industry}
                  onValueChange={setIndustry}
                  options={COMPANY_INDUSTRIES}
                />
              </Field>
              <div className="form-grid">
                <Field label={t("Country")}>
                  <Input
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </Field>
                <Field label={t("Currency")}>
                  <Select
                    label={t("Company currency")}
                    value={currency}
                    onValueChange={setCurrency}
                    options={CURRENCIES}
                  />
                </Field>
              </div>
            </>
          ) : (
            <>
              <Field
                label={t("Company email")}
                hint={t("Used on your invoices. You can add it later.")}
              >
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("hello@yourcompany.com")}
                />
              </Field>
              <Field label={t("VAT or tax number")}>
                <Input
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder={t("e.g. BE 0123.456.789")}
                />
              </Field>
              <Field label={t("Financial year starts in")}>
                <Select
                  label={t("Financial year start")}
                  value={fiscalMonth}
                  onValueChange={setFiscalMonth}
                  options={FISCAL_MONTH_OPTIONS}
                />
              </Field>
              <div className="onboarding-summary">
                <Building2 size={20} />
                <div>
                  <strong>{name}</strong>
                  <p>
                    {industry} · {country} · {currency}
                  </p>
                </div>
                <Check size={18} />
              </div>
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {errorMessage(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          {step === 2 ? (
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              {t("Back")}
            </Button>
          ) : (
            !required && (
              <Button type="button" variant="outline" onClick={onClose}>
                {t("Cancel")}
              </Button>
            )
          )}
          <Button type="submit" disabled={busy}>
            {busy ? (
              <Loader2 className="spin" size={16} />
            ) : step === 2 ? (
              <Check size={16} />
            ) : null}
            {step === 1 ? t("Continue") : t("Create company")}
            {step === 1 && <ChevronRight size={15} />}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

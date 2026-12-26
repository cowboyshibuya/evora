import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";
import { ClientOnly } from "@tanstack/react-router";
import { ArrowRight, ChevronDown } from "lucide-react";
import { t, useI18n } from "@/lib/i18n/react";
import { cn } from "@/lib/utils";
import { Logo } from "./common";
import { LivingTree } from "./living-tree";
import { PixelText } from "./pixel-text";
import { Button } from "./ui/button";

/* The previews carry charts and most of the app, so they load after the words. */
type Preview = "OverviewPreview" | "ForecastPreview" | "InvoicesPreview";
const preview = (name: Preview) =>
  lazy<ComponentType>(() =>
    import("./landing-previews").then((module) => ({ default: module[name] })),
  );
const OverviewPreview = preview("OverviewPreview"),
  ForecastPreview = preview("ForecastPreview"),
  InvoicesPreview = preview("InvoicesPreview");

/** Holds the space of a preview, so nothing moves when it arrives. */
function Stage({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("landing-stage", className)}>
      <ClientOnly>
        <Suspense>{children}</Suspense>
      </ClientOnly>
    </div>
  );
}

/** Login, one key away. Nothing on this page takes typing. */
function LoginButton() {
  useI18n();
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "l" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented
      )
        return;
      event.preventDefault();
      link.current?.click();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  return (
    <Button asChild>
      <a ref={link} href="/auth" aria-keyshortcuts="L">
        {t("Login")}
        <kbd aria-hidden="true">L</kbd>
      </a>
    </Button>
  );
}

export function Landing() {
  useI18n();
  const more = [
    [
      t("Repeating payments"),
      t(
        "Evora finds them in your transactions, then shows price increases and charges that did not arrive.",
      ),
    ],
    [
      t("Bank imports"),
      t(
        "Import a CSV of up to 5,000 rows. Importing the same file twice adds nothing.",
      ),
    ],
    [
      t("Month end"),
      t("Lock a month once it is checked. Every later change is logged."),
    ],
    [
      t("Recurring revenue"),
      t(
        "Follow monthly and annual plans, entered by hand or read from Stripe.",
      ),
    ],
    [
      t("Documents and notes"),
      t("Keep contracts, receipts and decisions beside your figures."),
    ],
    [
      t("Your AI assistant"),
      t(
        "Give it a read-only token for one company. Revoke it whenever you like.",
      ),
    ],
  ];
  const questions = [
    [
      t("Is it free?"),
      t(
        "Evora has no paid plan. It is open source under AGPL-3.0, so you can also run your own copy.",
      ),
    ],
    [
      t("Does Evora connect to my bank?"),
      t(
        "No. You import a CSV from your bank and confirm the balance it shows. Evora points out any difference and never corrects it for you.",
      ),
    ],
    [
      t("Who can see my company?"),
      t(
        "In Evora, only the people you invite. Each one is an admin, a member or a viewer, and viewers cannot change records.",
      ),
    ],
    [
      t("Does it replace my accountant?"),
      t(
        "No. Evora does not file returns or tell you that you are compliant. It prepares a pack of records for your accountant to check.",
      ),
    ],
    [
      t("Can I take my data with me?"),
      t(
        "Yes. Export to Excel, CSV or JSON, or download a ZIP with your original documents and invoice PDFs.",
      ),
    ],
  ];
  return (
    <div className="landing">
      <a className="skip-link" href="#main-content">
        {t("Skip to content")}
      </a>
      <div className="landing-hero">
        <LivingTree />
        <header>
          <a href="/" aria-label={t("Evora home")}>
            <Logo />
          </a>
          <nav aria-label={t("Main navigation")}>
            <a href="#product">{t("What it does")}</a>
            <a href="#questions">{t("Questions")}</a>
            <LoginButton />
          </nav>
        </header>
        <div className="landing-promise">
          <PixelText
            as="h1"
            lines={[t("Know where"), t("your money stands.")]}
          />
          <p>
            {t(
              "Cash, invoices, bills and documents for your small company, in one calm workspace.",
            )}
          </p>
          <div className="landing-actions">
            <Button asChild>
              <a href="/auth">
                {t("Create your account")}
                <ArrowRight size={16} />
              </a>
            </Button>
            <Button asChild variant="ghost">
              <a
                href="/overview"
                onClick={() => localStorage.removeItem("evora:signed-in")}
              >
                {t("Explore the demo")}
              </a>
            </Button>
          </div>
        </div>
      </div>
      <main id="main-content">
        <section id="product" className="landing-section">
          <div className="landing-lead">
            <h2>{t("The whole company, on one page.")}</h2>
            <p>
              {t(
                "See the cash you have, what is due in the next two weeks and what needs you now. In the app, every key figure opens to show how it was calculated.",
              )}
            </p>
          </div>
          <Stage className="landing-overview">
            <OverviewPreview />
          </Stage>
        </section>
        <section className="landing-section landing-pair">
          <div>
            <h2>{t("See the low point coming.")}</h2>
            <p>
              {t(
                "The forecast looks 90 days ahead and names the date your balance will be lowest.",
              )}
            </p>
            <Stage>
              <ForecastPreview />
            </Stage>
          </div>
          <div>
            <h2>{t("Know who still owes you.")}</h2>
            <p>
              {t(
                "Write an invoice, download the PDF and record the payment. Late ones stand out.",
              )}
            </p>
            <Stage>
              <InvoicesPreview />
            </Stage>
          </div>
        </section>
        <section className="landing-section">
          <div className="landing-lead">
            <h2>{t("And the rest of the paperwork.")}</h2>
          </div>
          <dl className="landing-more">
            {more.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section id="questions" className="landing-section landing-faq">
          <h2>{t("Good questions.")}</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <Logo />
      </footer>
    </div>
  );
}

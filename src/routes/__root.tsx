import { LanguageProvider, t, useI18n } from "@/lib/i18n/react";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { ThemeProvider, themeScript, useTheme } from "@/lib/theme";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: t("Evora — A little more clarity for your company") },
      {
        name: "description",
        content:
          "Your finances, invoices, documents, and plans. One thoughtful, open source workspace for your company.",
      },
      { name: "theme-color", content: "#f9f8f3" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  component: Root,
  notFoundComponent: NotFound,
});
function Root() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30000, refetchOnWindowFocus: true },
        },
      }),
  );
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <LanguageProvider>
          <ThemeProvider>
            <QueryClientProvider client={client}>
              <Outlet />
              <ThemedToaster />
            </QueryClientProvider>
          </ThemeProvider>
        </LanguageProvider>
        <Scripts />
      </body>
    </html>
  );
}
function ThemedToaster() {
  useI18n();
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{ className: "evora-toast" }}
    />
  );
}

function NotFound() {
  useI18n();
  return (
    <div className="app-loading">
      <h1>{t("This page has moved")}</h1>
      <a href="/overview">{t("Go to your overview")}</a>
    </div>
  );
}

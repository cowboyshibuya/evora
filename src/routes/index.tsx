import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { Landing } from "@/components/landing";
import { hasAccount } from "@/server/session";

const signedIn = createServerFn().handler(() => hasAccount(getRequest()));

export const Route = createFileRoute("/")({
  beforeLoad: async ({ location }) => {
    // Invitation links lead here; the workspace accepts them.
    if (
      new URLSearchParams(location.searchStr).has("invite") ||
      (await signedIn())
    )
      throw redirect({ href: `/overview${location.searchStr}` });
  },
  component: Landing,
});

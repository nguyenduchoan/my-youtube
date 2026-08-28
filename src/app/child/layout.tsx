import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ModeBadge } from "@/components/mode-badge";
import { SessionLogoutButton } from "@/components/session-logout-button";
import {
  isChildRequestContext,
  resolveRequestContext,
} from "@/server/auth/request-context";

export const dynamic = "force-dynamic";

export default async function ChildLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const context = await resolveRequestContext();

  if (!isChildRequestContext(context)) {
    redirect(context?.kind === "parent" ? "/parent/settings/security" : "/auth/sign-in");
  }

  return (
    <section className="protected-layout">
      <div className="protected-layout__heading">
        <ModeBadge mode="child" />
        <Link className="button button--quiet" href="/child/exit">
          Parent area
        </Link>
        <SessionLogoutButton />
      </div>
      {children}
    </section>
  );
}

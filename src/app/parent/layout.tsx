import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ModeBadge } from "@/components/mode-badge";
import { SessionLogoutButton } from "@/components/session-logout-button";
import {
  isParentRequestContext,
  resolveRequestContext,
} from "@/server/auth/request-context";

export const dynamic = "force-dynamic";

export default async function ParentLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const context = await resolveRequestContext();

  if (!isParentRequestContext(context)) {
    redirect(context?.kind === "child" ? "/child/exit" : "/auth/sign-in");
  }

  return (
    <section className="protected-layout">
      <div className="protected-layout__heading">
        <ModeBadge mode="parent" />
        <SessionLogoutButton />
      </div>
      {children}
    </section>
  );
}

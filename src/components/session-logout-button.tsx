"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";

async function getCsrfToken(): Promise<string> {
  const response = await fetch("/api/security/csrf", { cache: "no-store" });

  if (!response.ok) {
    throw new Error("CSRF token request failed.");
  }

  const payload: unknown = await response.json();

  if (
    !payload ||
    typeof payload !== "object" ||
    !("csrfToken" in payload) ||
    typeof payload.csrfToken !== "string"
  ) {
    throw new Error("CSRF token response was invalid.");
  }

  return payload.csrfToken;
}

export function SessionLogoutButton() {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  async function handleLogout() {
    setState("loading");

    try {
      const csrfToken = await getCsrfToken();
      const response = await fetch("/api/session/revoke", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: "{}",
      });

      if (!response.ok && response.status !== 401) {
        setState("error");
        return;
      }

      await signOut({ callbackUrl: "/auth/sign-in" });
    } catch {
      setState("error");
    }
  }

  return (
    <div>
      <button
        className="button button--quiet"
        disabled={state === "loading"}
        onClick={() => void handleLogout()}
        type="button"
      >
        {state === "loading" ? "Signing out…" : "Sign out"}
      </button>
      {state === "error" ? (
        <p role="alert">The session could not be signed out. Please try again.</p>
      ) : null}
    </div>
  );
}

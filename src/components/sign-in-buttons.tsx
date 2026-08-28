"use client";

import { signIn } from "next-auth/react";

export function SignInButtons({
  providers,
}: Readonly<{ providers: Array<{ id: string; label: string }> }>) {
  return (
    <div className="security-form">
      {providers.map((provider) => (
        <button
          key={provider.id}
          type="button"
          onClick={() => void signIn(provider.id, { callbackUrl: "/parent/settings/security" })}
        >
          {provider.label}
        </button>
      ))}
    </div>
  );
}

import { SignInButtons } from "@/components/sign-in-buttons";
import { getAuthRuntimeConfig } from "@/server/auth/config";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  const config = getAuthRuntimeConfig();
  const providers = [
    ...(config.google ? [{ id: "google", label: "Continue with Google" }] : []),
    ...(config.devAuthEnabled
      ? [{ id: "credentials", label: "Continue with local development access" }]
      : []),
  ];

  return (
    <section className="welcome" aria-labelledby="sign-in-title">
      <p className="eyebrow">Parent access</p>
      <h1 id="sign-in-title">Sign in to continue</h1>
      <p>
        Use a configured parent account. Access is granted only after the server
        matches the authenticated identity to an existing household parent.
      </p>
      <SignInButtons providers={providers} />
    </section>
  );
}

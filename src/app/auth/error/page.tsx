import Link from "next/link";

export default function AuthErrorPage() {
  return (
    <section className="error-state" aria-labelledby="auth-error-title">
      <p className="eyebrow">Sign-in unavailable</p>
      <h1 id="auth-error-title">We could not sign you in.</h1>
      <p>Please try again or contact the household administrator.</p>
      <Link className="button" href="/auth/sign-in">
        Return to sign in
      </Link>
    </section>
  );
}

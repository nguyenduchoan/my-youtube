"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  useEffect(() => {
    console.error("Application route failed", {
      name: error.name,
      digest: error.digest,
    });
  }, [error]);

  return (
    <section className="error-state" aria-labelledby="error-title">
      <p className="eyebrow">Something went wrong</p>
      <h1 id="error-title">This page is not available right now.</h1>
      <p>You can try again or return to the library later.</p>
      <button type="button" onClick={reset}>
        Try again
      </button>
    </section>
  );
}

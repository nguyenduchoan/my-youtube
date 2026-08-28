"use client";

import { type FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type LibraryStatus = "approved" | "revoked" | "stale" | "unavailable";

type LibraryItem = Readonly<{
  sourceVideoId: string;
  title: string;
  channelTitle: string;
  duration: string;
  status: LibraryStatus;
  expectedVersion: number;
}>;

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

function statusLabel(status: LibraryStatus): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "revoked":
      return "Revoked";
    case "stale":
      return "Metadata needs refresh";
    case "unavailable":
      return "Unavailable";
  }
}

function RevokeControl({
  sourceVideoId,
  expectedVersion,
}: Readonly<{ sourceVideoId: string; expectedVersion: number }>) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "conflict" | "error">("idle");
  const idempotencyKey = useRef<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedReason = reason.trim();

    if (trimmedReason.length === 0 || trimmedReason.length > 200) {
      setState("error");
      return;
    }

    setState("loading");
    idempotencyKey.current ??= crypto.randomUUID();

    try {
      const csrfToken = await getCsrfToken();
      const response = await fetch(`/api/parent/reviews/${sourceVideoId}/revoke`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
          "idempotency-key": idempotencyKey.current,
        },
        body: JSON.stringify({ expectedVersion, reason: trimmedReason }),
      });

      if (response.ok) {
        router.refresh();
        return;
      }

      if (response.status === 409) {
        setState("conflict");
        router.refresh();
        return;
      }

      idempotencyKey.current = null;
      setState("error");
    } catch {
      setState("error");
    }
  }

  return (
    <form className="revoke-control" onSubmit={handleSubmit}>
      <label htmlFor={`revoke-reason-${sourceVideoId}`}>Reason to revoke</label>
      <input
        id={`revoke-reason-${sourceVideoId}`}
        type="text"
        value={reason}
        maxLength={200}
        disabled={state === "loading"}
        onChange={(event) => {
          setReason(event.target.value);
          if (state !== "loading") {
            setState("idle");
          }
        }}
      />
      <button type="submit" disabled={state === "loading"} className="button button--quiet">
        {state === "loading" ? "Revoking…" : "Revoke"}
      </button>
      {state === "conflict" ? (
        <p role="status">This item changed and the library has been refreshed.</p>
      ) : null}
      {state === "error" ? (
        <p role="alert">Enter a reason and try revoking this video again.</p>
      ) : null}
    </form>
  );
}

export function ParentLibrary({ items }: Readonly<{ items: readonly LibraryItem[] }>) {
  if (items.length === 0) {
    return <p className="section-copy">There are no reviewed videos in this library yet.</p>;
  }

  return (
    <div className="parent-library" role="list" aria-label="Reviewed video library">
      {items.map((item) => (
        <article className="parent-library__item" role="listitem" key={item.sourceVideoId}>
          <div>
            <p className="video-card__eyebrow">{statusLabel(item.status)}</p>
            <h2>{item.title}</h2>
            <p>{item.channelTitle}</p>
            <p>{item.duration}</p>
          </div>
          {item.status !== "revoked" ? (
            <RevokeControl
              sourceVideoId={item.sourceVideoId}
              expectedVersion={item.expectedVersion}
            />
          ) : null}
        </article>
      ))}
    </div>
  );
}

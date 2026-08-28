"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ReviewCard } from "@/components/review-card";

type QueueItem = Readonly<{
  sourceVideoId: string;
  title: string;
  channelTitle: string;
  hasShortFormRisk: boolean;
  playable: boolean;
  metadataFresh: boolean;
  expectedVersion: number;
}>;

type QueueState = "idle" | "conflict" | "error";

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

function idempotencyKey(): string {
  return crypto.randomUUID();
}

export function ParentReviewQueue({ items }: Readonly<{ items: readonly QueueItem[] }>) {
  const router = useRouter();
  const [state, setState] = useState<QueueState>("idle");
  const [busySourceVideoId, setBusySourceVideoId] = useState<string | null>(null);
  const submissionKeys = useRef(new Map<string, string>());

  async function submit(
    sourceVideoId: string,
    action: "APPROVE" | "REJECT",
    expectedVersion: number | undefined,
  ) {
    if (expectedVersion === undefined) {
      setState("error");
      return;
    }

    setState("idle");
    setBusySourceVideoId(sourceVideoId);
    const key = `${sourceVideoId}:${action}:${expectedVersion}`;
    const retryKey = submissionKeys.current.get(key) ?? idempotencyKey();
    submissionKeys.current.set(key, retryKey);

    try {
      const csrfToken = await getCsrfToken();
      const response = await fetch(`/api/parent/reviews/${sourceVideoId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
          "idempotency-key": retryKey,
        },
        body: JSON.stringify({ action, expectedVersion }),
      });

      if (response.ok) {
        submissionKeys.current.delete(key);
        router.refresh();
        return;
      }

      if (response.status === 409) {
        setState("conflict");
        router.refresh();
        return;
      }

      submissionKeys.current.delete(key);
      setState("error");
    } catch {
      setState("error");
    } finally {
      setBusySourceVideoId(null);
    }
  }

  if (items.length === 0) {
    return <p className="section-copy">There are no videos waiting for review.</p>;
  }

  return (
    <section aria-label="Pending video reviews">
      {state === "conflict" ? (
        <p className="form-warning" role="status">
          The review queue changed. It has been refreshed.
        </p>
      ) : null}
      {state === "error" ? (
        <p role="alert">That review could not be completed. Please try again.</p>
      ) : null}
      {items.map((item) => (
        <ReviewCard
          key={item.sourceVideoId}
          candidateId={item.sourceVideoId}
          title={item.title}
          source={item.channelTitle}
          risk={item.hasShortFormRisk ? "Short-form risk" : "No duration risk"}
          playability={item.playable ? "Playable when approved" : "Not playable"}
          freshness={item.metadataFresh ? "Local candidate" : "Metadata needs refresh"}
          expectedVersion={item.expectedVersion}
          disabled={busySourceVideoId === item.sourceVideoId}
          onApprove={(sourceVideoId, expectedVersion) =>
            void submit(sourceVideoId, "APPROVE", expectedVersion)
          }
          onReject={(sourceVideoId, expectedVersion) =>
            void submit(sourceVideoId, "REJECT", expectedVersion)
          }
        />
      ))}
    </section>
  );
}

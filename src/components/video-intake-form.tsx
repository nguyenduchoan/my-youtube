"use client";

import { type FormEvent, useRef, useState } from "react";

type FormState = "idle" | "invalid" | "loading" | "success" | "unavailable" | "error";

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

function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

function successMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("outcome" in payload)) {
    return null;
  }

  switch (payload.outcome) {
    case "PENDING":
      return "created" in payload && payload.created === false
        ? "This video is already waiting for review."
        : "Video added for review. It is pending and not visible in the child library.";
    case "APPROVED":
      return "This video is already approved in the child library.";
    case "REJECTED":
      return "This video was already reviewed and rejected.";
    case "REVOKED":
      return "This video was approved previously and is now revoked.";
    default:
      return null;
  }
}

export function VideoIntakeForm() {
  const [input, setInput] = useState("");
  const [state, setState] = useState<FormState>("idle");
  const [successCopy, setSuccessCopy] = useState("");
  const idempotencyKey = useRef<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (input.trim().length === 0 || input.length > 2048) {
      setState("invalid");
      return;
    }

    setState("loading");
    idempotencyKey.current ??= createIdempotencyKey();

    try {
      const csrfToken = await getCsrfToken();
      const response = await fetch("/api/parent/videos", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
          "idempotency-key": idempotencyKey.current,
        },
        body: JSON.stringify({ input }),
      });

      if (response.status === 201 || response.status === 200) {
        const message = successMessage(await response.json());

        if (!message) {
          setState("error");
          return;
        }

        setSuccessCopy(message);
        setState("success");
        setInput("");
        idempotencyKey.current = null;
        return;
      }

      if (response.status === 422 || response.status === 503) {
        setState("unavailable");
        return;
      }

      idempotencyKey.current = null;
      setState(response.status === 400 ? "invalid" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <form className="security-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor="video-input">YouTube video link or video ID</label>
      <input
        id="video-input"
        name="input"
        type="text"
        value={input}
        disabled={state === "loading"}
        maxLength={2048}
        onChange={(event) => {
          setInput(event.target.value);
          if (state !== "loading") {
            setState("idle");
          }
        }}
        aria-describedby="video-input-help"
      />
      <p id="video-input-help">The video will be checked before it enters review.</p>
      <button disabled={state === "loading"} type="submit">
        {state === "loading" ? "Checking video…" : "Add for review"}
      </button>
      {state === "invalid" ? (
        <p role="alert">Enter one valid YouTube video link or video ID.</p>
      ) : null}
      {state === "success" ? (
        <p className="form-success" role="status">
          {successCopy}
        </p>
      ) : null}
      {state === "unavailable" ? (
        <p role="alert">This video is unavailable for the family library.</p>
      ) : null}
      {state === "error" ? (
        <p role="alert">The video could not be added. Please try again.</p>
      ) : null}
    </form>
  );
}

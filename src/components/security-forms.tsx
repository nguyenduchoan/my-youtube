"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { PinInput } from "@/components/pin-input";

type FormState =
  | "idle"
  | "submitting"
  | "saved"
  | "blocked"
  | "error"
  | "wrong"
  | "cooldown"
  | "expired";

async function postWithCsrf(path: string, body: Record<string, string>): Promise<Response> {
  const csrfResponse = await fetch("/api/security/csrf", { cache: "no-store" });

  if (!csrfResponse.ok) {
    throw new Error("CSRF token request failed.");
  }

  const payload: unknown = await csrfResponse.json();

  if (
    !payload ||
    typeof payload !== "object" ||
    !("csrfToken" in payload) ||
    typeof payload.csrfToken !== "string"
  ) {
    throw new Error("CSRF token response was invalid.");
  }

  return fetch(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": payload.csrfToken,
    },
    body: JSON.stringify(body),
  });
}

export function SetChildPinForm() {
  const [pin, setPin] = useState("");
  const [state, setState] = useState<FormState>("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pin.length !== 6) {
      setState("error");
      return;
    }

    setState("submitting");

    try {
      const response = await postWithCsrf("/api/admin/security/child-pin", { pin });
      setState(response.ok ? "saved" : "error");
      setPin("");
    } catch {
      setState("error");
    }
  }

  return (
    <form className="security-form" onSubmit={handleSubmit}>
      <PinInput disabled={state === "submitting"} onChange={setPin} />
      <button disabled={state === "submitting"} type="submit">
        {state === "submitting" ? "Saving code…" : "Save exit code"}
      </button>
      {state === "saved" ? (
        <p className="form-success" role="status">
          Exit code saved.
        </p>
      ) : null}
      {state === "error" ? <p role="alert">The code could not be saved.</p> : null}
    </form>
  );
}

export function EnterChildModeButton() {
  const router = useRouter();
  const [state, setState] = useState<FormState>("idle");

  async function handleEnterChildMode() {
    setState("submitting");

    try {
      const response = await postWithCsrf("/api/session/mode/child", {});

      if (response.ok) {
        router.replace("/child");
        router.refresh();
        return;
      }

      setState(response.status === 403 ? "blocked" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="security-form">
      <button
        disabled={state === "submitting"}
        onClick={() => void handleEnterChildMode()}
        type="button"
      >
        {state === "submitting" ? "Entering child mode…" : "Enter child mode"}
      </button>
      {state === "blocked" ? (
        <p role="alert">Set an exit code before entering child mode.</p>
      ) : null}
      {state === "error" ? (
        <p role="alert">Child mode could not be started. Please try again.</p>
      ) : null}
    </div>
  );
}

export function ExitChildModeForm() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [state, setState] = useState<FormState>("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pin.length !== 6) {
      setState("wrong");
      return;
    }

    setState("submitting");

    try {
      const response = await postWithCsrf("/api/session/mode/parent", { pin });

      if (response.ok) {
        router.replace("/parent/settings/security");
        router.refresh();
        return;
      }

      setState(
        response.status === 429
          ? "cooldown"
          : response.status === 401
            ? "expired"
            : "wrong",
      );
    } catch {
      setState("error");
    }
  }

  return (
    <form className="security-form" onSubmit={handleSubmit}>
      <PinInput disabled={state === "submitting"} onChange={setPin} />
      <button disabled={state === "submitting"} type="submit">
        {state === "submitting" ? "Checking code…" : "Return to parent mode"}
      </button>
      {state === "cooldown" ? (
        <p role="alert">Please wait before trying again.</p>
      ) : null}
      {state === "wrong" ? <p role="alert">That exit code is not correct.</p> : null}
      {state === "expired" ? (
        <p role="alert">This child session has expired. Please sign in again.</p>
      ) : null}
      {state === "error" ? <p role="alert">The code could not be accepted.</p> : null}
    </form>
  );
}

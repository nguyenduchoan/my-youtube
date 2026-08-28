import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));

vi.mock("next-auth/react", () => ({ signOut }));

import { SessionLogoutButton } from "@/components/session-logout-button";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SessionLogoutButton", () => {
  it("revokes the backing session before clearing Auth.js browser state", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    signOut.mockResolvedValue(undefined);

    render(<SessionLogoutButton />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/session/revoke", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": "csrf-token",
      },
      body: "{}",
    });
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/auth/sign-in" });
    expect(fetchMock.mock.invocationCallOrder[1]).toBeLessThan(
      signOut.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("keeps Auth.js state when app-session revocation fails", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SessionLogoutButton />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The session could not be signed out.",
    );
    expect(signOut).not.toHaveBeenCalled();
  });
});

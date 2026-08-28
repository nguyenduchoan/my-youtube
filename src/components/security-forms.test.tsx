import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { replace, refresh } = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

import { EnterChildModeButton } from "@/components/security-forms";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("EnterChildModeButton", () => {
  it("enters child mode through the protected session transition", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<EnterChildModeButton />);
    await user.click(screen.getByRole("button", { name: "Enter child mode" }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/child");
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/session/mode/child", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": "csrf-token",
      },
      body: "{}",
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("explains that an exit code is required before child mode", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "csrf-token" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<EnterChildModeButton />);
    await user.click(screen.getByRole("button", { name: "Enter child mode" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Set an exit code before entering child mode.",
    );
    expect(replace).not.toHaveBeenCalled();
  });
});

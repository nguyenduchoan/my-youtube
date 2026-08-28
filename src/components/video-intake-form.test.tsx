import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VideoIntakeForm } from "@/components/video-intake-form";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("VideoIntakeForm", () => {
  it("shows the pending, not-visible success state after a safe intake response", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: "csrf-token" })))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ outcome: "PENDING" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoIntakeForm />);
    await user.type(screen.getByLabelText("YouTube video link or video ID"), "dQw4w9WgXcQ");
    await user.click(screen.getByRole("button", { name: "Add for review" }));

    expect(
      await screen.findByText("Video added for review. It is pending and not visible in the child library."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/parent/videos",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ input: "dQw4w9WgXcQ" }),
        headers: expect.objectContaining({ "idempotency-key": expect.any(String) }),
      }),
    );
  });

  it("shows the persisted state instead of resetting a duplicate to pending", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: "csrf-token" })))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ outcome: "APPROVED", created: false }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoIntakeForm />);
    await user.type(
      screen.getByLabelText("YouTube video link or video ID"),
      "dQw4w9WgXcQ",
    );
    await user.click(screen.getByRole("button", { name: "Add for review" }));

    expect(
      await screen.findByText("This video is already approved in the child library."),
    ).toBeInTheDocument();
  });

  it("does not make a request for an empty input", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoIntakeForm />);
    await user.click(screen.getByRole("button", { name: "Add for review" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter one valid YouTube video link or video ID.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

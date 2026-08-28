import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const router = { refresh: vi.fn() };

vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { ParentReviewQueue } from "@/components/parent-review-queue";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ParentReviewQueue", () => {
  it("sends the card expected version and refreshes after a review conflict", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: "csrf-token" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "REVIEW_CONFLICT" }), { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ParentReviewQueue
        items={[
          {
            sourceVideoId: "00000000-0000-4000-8000-000000000003",
            title: "Garden Study",
            channelTitle: "Family channel",
            hasShortFormRisk: false,
            playable: true,
            metadataFresh: true,
            expectedVersion: 4,
          },
        ]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("The review queue changed. It has been refreshed.")).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/parent/reviews/00000000-0000-4000-8000-000000000003",
      expect.objectContaining({
        body: JSON.stringify({ action: "APPROVE", expectedVersion: 4 }),
      }),
    );
  });
});

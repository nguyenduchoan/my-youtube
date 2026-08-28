import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createChildLibraryServiceForRequest,
  getAppOrigin,
  headers,
  resolveRequestContext,
} = vi.hoisted(() => ({
  createChildLibraryServiceForRequest: vi.fn(),
  getAppOrigin: vi.fn(),
  headers: vi.fn(),
  resolveRequestContext: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers }));
vi.mock("@/server/auth/request-context", () => ({
  isChildRequestContext: (context: { kind?: string } | null) => context?.kind === "child",
  resolveRequestContext,
}));
vi.mock("@/server/security/config", () => ({ getAppOrigin }));
vi.mock("@/server/video-services", () => ({ createChildLibraryServiceForRequest }));

import ChildWatchPage from "@/app/child/watch/[sourceVideoId]/page";

const childContext = {
  kind: "child" as const,
  appSessionId: "session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  childProfileId: "child-id",
  sessionVersion: 1,
};

const deniedTitle = "Private title that must not render";
const deniedVideoId = "dQw4w9WgXcQ";

describe("child watch page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a generic denial without player script, container, title, or video ID", async () => {
    resolveRequestContext.mockResolvedValue(childContext);
    createChildLibraryServiceForRequest.mockResolvedValue({
      authorizeWatch: vi.fn().mockResolvedValue({ authorized: false }),
    });

    render(
      await ChildWatchPage({
        params: Promise.resolve({ sourceVideoId: deniedVideoId }),
      }),
    );

    expect(screen.getByText("Playback unavailable")).toBeInTheDocument();
    expect(screen.queryByText(deniedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(deniedVideoId)).not.toBeInTheDocument();
    expect(screen.queryByTestId("youtube-player-container")).not.toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector('script[src="https://www.youtube.com/iframe_api"]')).toBeNull();
    expect(headers).not.toHaveBeenCalled();
  });

  it("denies a parent-mode context before child library authorization", async () => {
    resolveRequestContext.mockResolvedValue({ ...childContext, kind: "parent" });

    render(
      await ChildWatchPage({
        params: Promise.resolve({ sourceVideoId: deniedVideoId }),
      }),
    );

    expect(screen.getByText("Playback unavailable")).toBeInTheDocument();
    expect(createChildLibraryServiceForRequest).not.toHaveBeenCalled();
    expect(getAppOrigin).not.toHaveBeenCalled();
  });
});

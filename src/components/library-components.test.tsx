import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PinInput } from "@/components/pin-input";
import { PlayerFrame } from "@/components/player-frame";
import { ReviewCard } from "@/components/review-card";
import { VideoGrid } from "@/components/video-grid";
import { VideoCard } from "@/components/video-card";

describe("PlayerFrame", () => {
  it("does not render children before authorization", () => {
    render(
      <PlayerFrame authorized={false}>
        <p>Private player content</p>
      </PlayerFrame>,
    );

    expect(screen.queryByText("Private player content")).not.toBeInTheDocument();
    expect(screen.getByText("Playback is unavailable.")).toBeInTheDocument();
  });

  it("renders children after authorization", () => {
    render(
      <PlayerFrame authorized>
        <p>Private player content</p>
      </PlayerFrame>,
    );

    expect(screen.getByText("Private player content")).toBeInTheDocument();
  });
});

describe("VideoGrid", () => {
  it("renders its empty state without a video list", () => {
    render(<VideoGrid videos={[]} />);

    expect(screen.getByText("No videos are ready yet")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});

describe("VideoCard", () => {
  it("renders malicious metadata as text and refuses an unsafe thumbnail URL", () => {
    const maliciousTitle = '<img src=x onerror="window.alert(1)">';

    render(
      <VideoCard
        video={{
          id: "video-1",
          title: maliciousTitle,
          channelTitle: "<script>window.alert(1)</script>",
          duration: "1:00",
          thumbnailUrl: "javascript:alert(1)",
        }}
      />,
    );

    expect(screen.getByText(maliciousTitle)).toBeInTheDocument();
    expect(screen.getByText("<script>window.alert(1)</script>")).toBeInTheDocument();
    expect(document.querySelector(".video-card img")).toBeNull();
    expect(document.querySelector("script")).toBeNull();
  });
});

describe("PinInput", () => {
  it("advances through numeric fields and reports a completed code", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onComplete = vi.fn();

    render(<PinInput onChange={onChange} onComplete={onComplete} />);

    const firstField = screen.getByLabelText("Exit code digit 1 of 6");
    await user.type(firstField, "123456");

    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(screen.getByLabelText("Exit code digit 6 of 6")).toHaveFocus();
  });

  it("moves back and clears the previous field with Backspace", async () => {
    const user = userEvent.setup();

    render(<PinInput />);

    const firstField = screen.getByLabelText("Exit code digit 1 of 6");
    await user.type(firstField, "12");
    const thirdField = screen.getByLabelText("Exit code digit 3 of 6");
    await user.keyboard("{Backspace}");

    expect(screen.getByLabelText("Exit code digit 2 of 6")).toHaveFocus();
    expect(screen.getByLabelText("Exit code digit 2 of 6")).toHaveValue("");
    expect(thirdField).toHaveValue("");
  });
});

describe("ReviewCard", () => {
  it("calls the supplied review action callbacks", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    const onReject = vi.fn();

    render(
      <ReviewCard
        candidateId="candidate-1"
        title="Garden Study"
        source="Direct video candidate"
        risk="Short-form risk"
        playability="Playable when approved"
        freshness="Local candidate"
        onApprove={onApprove}
        onReject={onReject}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(screen.getByRole("button", { name: "Reject" }));

    expect(onApprove).toHaveBeenCalledWith("candidate-1");
    expect(onReject).toHaveBeenCalledWith("candidate-1");
  });
});

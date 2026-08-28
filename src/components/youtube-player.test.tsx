import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildPlayerOptions, YouTubePlayer } from "./youtube-player";

afterEach(async () => {
  const script = document.getElementById("youtube-iframe-api");
  script?.dispatchEvent(new Event("error"));
  await Promise.resolve();
  cleanup();
  script?.remove();
  delete window.YT;
  delete window.onYouTubeIframeAPIReady;
});

describe("YouTubePlayer", () => {
  it("renders no player container, iframe, or IFrame API script before authorization", () => {
    render(
      <YouTubePlayer
        authorization={{ authorized: false }}
        origin="https://library.example"
        nonce="test-nonce"
      />,
    );

    expect(screen.queryByTestId("youtube-player-container")).not.toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
    expect(
      document.querySelector('script[src="https://www.youtube.com/iframe_api"]'),
    ).toBeNull();
  });

  it("adds the current CSP nonce to the IFrame API script", () => {
    render(
      <YouTubePlayer
        authorization={{ authorized: true, youtubeVideoId: "dQw4w9WgXcQ" }}
        origin="https://library.example"
        nonce="current-csp-nonce"
      />,
    );

    expect(
      document.querySelector('script[src="https://www.youtube.com/iframe_api"]'),
    ).toHaveAttribute("nonce", "current-csp-nonce");
  });

  it("removes failed script state so a later mount can retry", async () => {
    const unavailable = vi.fn();
    const first = render(
      <YouTubePlayer
        authorization={{ authorized: true, youtubeVideoId: "dQw4w9WgXcQ" }}
        origin="https://library.example"
        nonce="first-nonce"
        onUnavailable={unavailable}
      />,
    );
    const failedScript = document.getElementById("youtube-iframe-api");

    expect(failedScript).not.toBeNull();
    failedScript?.dispatchEvent(new Event("error"));
    await waitFor(() => expect(unavailable).toHaveBeenCalledOnce());
    expect(document.getElementById("youtube-iframe-api")).toBeNull();

    first.unmount();
    render(
      <YouTubePlayer
        authorization={{ authorized: true, youtubeVideoId: "dQw4w9WgXcQ" }}
        origin="https://library.example"
        nonce="retry-nonce"
      />,
    );

    const retryScript = document.getElementById("youtube-iframe-api");
    expect(retryScript).not.toBeNull();
    expect(retryScript).not.toBe(failedScript);
    expect(retryScript).toHaveAttribute("nonce", "retry-nonce");
  });

  it("builds the official API configuration with a strict origin", () => {
    expect(buildPlayerOptions("https://library.example")).toEqual({
      autoplay: 0,
      controls: 1,
      enablejsapi: 1,
      origin: "https://library.example",
      playsinline: 1,
      rel: 0,
    });
    expect(buildPlayerOptions("https://library.example/watch")).toBeNull();
    expect(buildPlayerOptions("not-an-origin")).toBeNull();
  });
});

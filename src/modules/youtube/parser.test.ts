// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  isYouTubeVideoId,
  parseYouTubeVideoInput,
} from "@/modules/youtube/parser";

const videoId = "dQw4w9WgXcQ";

describe("parseYouTubeVideoInput", () => {
  it.each([
    [videoId, "id"],
    [`https://youtube.com/watch?v=${videoId}`, "url"],
    [`https://www.youtube.com/watch?v=${videoId}`, "url"],
    [`https://m.youtube.com/watch?v=${videoId}`, "url"],
    [`https://youtu.be/${videoId}`, "url"],
    [`https://youtube.com/shorts/${videoId}`, "url"],
    [`https://youtube.com/embed/${videoId}`, "url"],
  ] as const)("accepts the allowlisted form %s", (input, source) => {
    expect(parseYouTubeVideoInput(input)).toEqual({
      ok: true,
      source,
      videoId,
    });
  });

  it.each([
    "dQw4w9WgXc",
    "dQw4w9WgXcQQ",
    "dQw4w9WgXc!",
    ` ${videoId}`,
    `${videoId} `,
    `http://youtube.com/watch?v=${videoId}`,
    `https://youtube.com:443/watch?v=${videoId}`,
    `https://youtube.com@evil.example/watch?v=${videoId}`,
    `https://user:password@youtube.com/watch?v=${videoId}`,
    `https://youtube.com.evil.example/watch?v=${videoId}`,
    `https://evil.youtube.com/watch?v=${videoId}`,
    `https://youtube.com./watch?v=${videoId}`,
    `https://localhost/watch?v=${videoId}`,
    `https://127.0.0.1/watch?v=${videoId}`,
    `https://10.0.0.1/watch?v=${videoId}`,
    `https://192.168.0.1/watch?v=${videoId}`,
    `https://169.254.169.254/watch?v=${videoId}`,
    `https://[::1]/watch?v=${videoId}`,
    `https://youtube.com/watch?v=${videoId}&v=otherVideo`,
    `https://youtube.com/watch?v=${videoId}&feature=share`,
    `https://youtube.com/watch?v=${videoId}#fragment`,
    `https://youtube.com/watch?v=${videoId}/`,
    `https://youtube.com/watch/?v=${videoId}`,
    `https://youtube.com/%77atch?v=${videoId}`,
    `https://youtube.com/redirect?target=https://youtu.be/${videoId}`,
    `https://youtube.com/channel/${videoId}`,
    `https://www.youtube.com/shorts/${videoId}`,
    `https://m.youtube.com/embed/${videoId}`,
    `https://youtu.be/${videoId}/`,
    `https://youtu.be/${videoId}?feature=share`,
    `https://youtu.be/${videoId}#fragment`,
    `https://youtube.com/embed/${videoId}?autoplay=1`,
    `https://youtube.com/shorts/${videoId}?si=token`,
  ])("rejects spoofed or unsupported input %s", (input) => {
    expect(parseYouTubeVideoInput(input)).toEqual({
      ok: false,
      reason: "INVALID_YOUTUBE_VIDEO_INPUT",
    });
  });

  it("accepts only raw 11-character video IDs", () => {
    expect(isYouTubeVideoId(videoId)).toBe(true);
    expect(isYouTubeVideoId(`https://youtu.be/${videoId}`)).toBe(false);
    expect(isYouTubeVideoId("short")).toBe(false);
  });
});

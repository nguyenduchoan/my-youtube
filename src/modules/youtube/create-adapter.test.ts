// @vitest-environment node

import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createYouTubeMetadataAdapter } from "@/modules/youtube/create-adapter";
import { FakeYouTubeMetadataAdapter } from "@/modules/youtube/fake-adapter";
import { LiveYouTubeMetadataAdapter } from "@/modules/youtube/live-adapter";
import { UnconfiguredYouTubeMetadataAdapter } from "@/modules/youtube/unconfigured-adapter";

const testApiKey = `not-a-secret-test-key-${randomUUID()}`;

describe("createYouTubeMetadataAdapter", () => {
  it("selects the configured adapter without exposing live credentials", () => {
    expect(
      createYouTubeMetadataAdapter({ YOUTUBE_ADAPTER: "unconfigured" }),
    ).toBeInstanceOf(UnconfiguredYouTubeMetadataAdapter);
    expect(
      createYouTubeMetadataAdapter({ YOUTUBE_ADAPTER: "fake" }),
    ).toBeInstanceOf(FakeYouTubeMetadataAdapter);
    expect(
      createYouTubeMetadataAdapter({
        YOUTUBE_ADAPTER: "live",
        YOUTUBE_API_KEY: testApiKey,
      }),
    ).toBeInstanceOf(LiveYouTubeMetadataAdapter);
  });

  it("rejects an invalid live configuration defensively", () => {
    expect(() =>
      createYouTubeMetadataAdapter({ YOUTUBE_ADAPTER: "live" }),
    ).toThrow("YOUTUBE_API_KEY is required for the live adapter.");
  });
});

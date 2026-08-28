// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  DEFAULT_FAKE_YOUTUBE_VIDEO_ID,
  FakeYouTubeMetadataAdapter,
} from "@/modules/youtube/fake-adapter";

const configuredVideoId = "dQw4w9WgXcQ";

describe("FakeYouTubeMetadataAdapter", () => {
  it("returns configured outcomes deterministically", async () => {
    const configuredOutcome = {
      kind: "playable" as const,
      metadata: {
        videoId: configuredVideoId,
        title: "Deterministic test title",
        channelId: "UC1234567890abcdefghijk",
        channelTitle: "Deterministic test channel",
        thumbnailUrl: `https://i.ytimg.com/vi/${configuredVideoId}/hqdefault.jpg`,
        publishedAt: "2026-08-28T12:34:56.000Z",
        durationSeconds: 181,
        riskFlags: [],
        embeddable: true as const,
      },
    };
    const adapter = new FakeYouTubeMetadataAdapter(
      new Map([[configuredVideoId, configuredOutcome]]),
    );

    await expect(adapter.getMetadata(configuredVideoId)).resolves.toEqual(
      configuredOutcome,
    );
    await expect(adapter.getMetadata(configuredVideoId)).resolves.toEqual(
      configuredOutcome,
    );
  });

  it("provides a deterministic default metadata fixture", async () => {
    const adapter = new FakeYouTubeMetadataAdapter();

    await expect(adapter.getMetadata(DEFAULT_FAKE_YOUTUBE_VIDEO_ID)).resolves.toEqual({
      kind: "playable",
      metadata: {
        videoId: DEFAULT_FAKE_YOUTUBE_VIDEO_ID,
        title: "Deterministic fake video",
        channelId: "UCfakechannel00000000000",
        channelTitle: "Deterministic fake channel",
        thumbnailUrl: `https://i.ytimg.com/vi/${DEFAULT_FAKE_YOUTUBE_VIDEO_ID}/hqdefault.jpg`,
        publishedAt: "2026-01-01T00:00:00.000Z",
        durationSeconds: 181,
        riskFlags: [],
        embeddable: true,
      },
    });
  });

  it("fails closed for missing or malformed IDs", async () => {
    const adapter = new FakeYouTubeMetadataAdapter();

    await expect(adapter.getMetadata("A1b2C3d4E5_")).resolves.toEqual({
      kind: "unplayable",
      reason: "MISSING",
    });
    await expect(adapter.getMetadata("invalid")).resolves.toEqual({
      kind: "unknown",
      reason: "INVALID_VIDEO_ID",
    });
  });
});

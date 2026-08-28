import { isYouTubeVideoId } from "./parser";
import type { YouTubeMetadataOutcome, YouTubeMetadataPort } from "./types";

export const DEFAULT_FAKE_YOUTUBE_VIDEO_ID = "FAKEvideo01";

const defaultOutcomes = new Map<string, YouTubeMetadataOutcome>([
  [
    DEFAULT_FAKE_YOUTUBE_VIDEO_ID,
    {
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
    },
  ],
]);

export class FakeYouTubeMetadataAdapter implements YouTubeMetadataPort {
  private readonly outcomes: ReadonlyMap<string, YouTubeMetadataOutcome>;

  constructor(outcomes: ReadonlyMap<string, YouTubeMetadataOutcome> = new Map()) {
    this.outcomes = new Map([...defaultOutcomes, ...outcomes]);
  }

  async getMetadata(videoId: string): Promise<YouTubeMetadataOutcome> {
    if (!isYouTubeVideoId(videoId)) {
      return { kind: "unknown", reason: "INVALID_VIDEO_ID" };
    }

    return this.outcomes.get(videoId) ?? { kind: "unplayable", reason: "MISSING" };
  }
}

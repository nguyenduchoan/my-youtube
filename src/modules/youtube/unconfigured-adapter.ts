import type { YouTubeMetadataOutcome, YouTubeMetadataPort } from "./types";

export class UnconfiguredYouTubeMetadataAdapter implements YouTubeMetadataPort {
  async getMetadata(): Promise<YouTubeMetadataOutcome> {
    return { kind: "unknown", reason: "UNCONFIGURED" };
  }
}

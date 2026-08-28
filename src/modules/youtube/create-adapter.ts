import "server-only";

import {
  getServerConfig,
  type ServerConfig,
} from "@/server/config";

import { FakeYouTubeMetadataAdapter } from "./fake-adapter";
import { LiveYouTubeMetadataAdapter } from "./live-adapter";
import type { YouTubeMetadataPort } from "./types";
import { UnconfiguredYouTubeMetadataAdapter } from "./unconfigured-adapter";

export function getYouTubeMetadataAdapter(): YouTubeMetadataPort {
  return createYouTubeMetadataAdapter(getServerConfig());
}

export function createYouTubeMetadataAdapter(
  config: Pick<ServerConfig, "YOUTUBE_ADAPTER" | "YOUTUBE_API_KEY">,
): YouTubeMetadataPort {
  switch (config.YOUTUBE_ADAPTER) {
    case "unconfigured":
      return new UnconfiguredYouTubeMetadataAdapter();
    case "fake":
      return new FakeYouTubeMetadataAdapter();
    case "live":
      if (!config.YOUTUBE_API_KEY) {
        throw new Error("YOUTUBE_API_KEY is required for the live adapter.");
      }

      return new LiveYouTubeMetadataAdapter({ apiKey: config.YOUTUBE_API_KEY });
  }
}

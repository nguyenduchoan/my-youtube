export type YouTubeRiskFlag = "SHORT_FORM_RISK";

export interface PlayableYouTubeVideoMetadata {
  readonly videoId: string;
  readonly title: string;
  readonly channelId: string;
  readonly channelTitle: string;
  readonly thumbnailUrl: string;
  readonly publishedAt: string;
  readonly durationSeconds: number;
  readonly riskFlags: readonly YouTubeRiskFlag[];
  readonly embeddable: true;
}

export type YouTubeUnplayableReason =
  | "MISSING"
  | "PRIVATE"
  | "UPLOAD_FAILED"
  | "UPLOAD_REJECTED"
  | "UPLOAD_DELETED"
  | "NOT_EMBEDDABLE"
  | "RESTRICTED";

export type YouTubeUnknownReason =
  | "INVALID_VIDEO_ID"
  | "INVALID_RESPONSE"
  | "INVALID_DURATION"
  | "UNRECOGNIZED_PRIVACY_STATUS"
  | "UNRECOGNIZED_UPLOAD_STATUS"
  | "UPLOADING"
  | "REQUEST_REJECTED"
  | "NETWORK_FAILURE"
  | "TIMEOUT"
  | "RETRY_EXHAUSTED"
  | "UNCONFIGURED";

export type YouTubeMetadataOutcome =
  | {
      readonly kind: "playable";
      readonly metadata: PlayableYouTubeVideoMetadata;
    }
  | {
      readonly kind: "unplayable";
      readonly reason: YouTubeUnplayableReason;
    }
  | {
      readonly kind: "unknown";
      readonly reason: YouTubeUnknownReason;
    };

export interface YouTubeMetadataPort {
  getMetadata(videoId: string): Promise<YouTubeMetadataOutcome>;
}

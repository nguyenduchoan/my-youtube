import "server-only";

import { getYouTubeRiskFlags, parseYouTubeIso8601Duration } from "./duration";
import { isYouTubeVideoId } from "./parser";
import type { YouTubeMetadataOutcome, YouTubeMetadataPort } from "./types";

const YOUTUBE_VIDEOS_ENDPOINT = "https://www.googleapis.com/youtube/v3/videos";
const DEFAULT_DEADLINE_MS = 10_000;
const DEFAULT_CONNECT_TIMEOUT_MS = 2_000;
const DEFAULT_MAX_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 250;
const MAX_RETRY_BACKOFF_MS = 1_000;
const MAX_TITLE_LENGTH = 200;
const MAX_CHANNEL_ID_LENGTH = 128;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const THUMBNAIL_QUALITIES = [
  "maxres",
  "standard",
  "high",
  "medium",
  "default",
] as const;

type FetchImplementation = typeof fetch;

type Sleep = (milliseconds: number) => Promise<void>;

export interface LiveYouTubeMetadataAdapterOptions {
  readonly apiKey: string;
  readonly fetchImplementation?: FetchImplementation;
  readonly now?: () => number;
  readonly sleep?: Sleep;
  readonly deadlineMs?: number;
  readonly connectTimeoutMs?: number;
  readonly maxAttempts?: number;
}

interface AdapterOptions {
  readonly apiKey: string;
  readonly fetchImplementation: FetchImplementation;
  readonly now: () => number;
  readonly sleep: Sleep;
  readonly deadlineMs: number;
  readonly connectTimeoutMs: number;
  readonly maxAttempts: number;
}

export class LiveYouTubeMetadataAdapter implements YouTubeMetadataPort {
  private readonly options: AdapterOptions;

  constructor(options: LiveYouTubeMetadataAdapterOptions) {
    this.options = {
      apiKey: options.apiKey,
      fetchImplementation:
        options.fetchImplementation ?? globalThis.fetch.bind(globalThis),
      now: options.now ?? Date.now,
      sleep: options.sleep ?? sleep,
      deadlineMs: options.deadlineMs ?? DEFAULT_DEADLINE_MS,
      connectTimeoutMs:
        options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS,
      maxAttempts: options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    };

    if (!this.options.apiKey.trim()) {
      throw new Error("A YouTube API key is required for the live adapter.");
    }

    if (
      !Number.isInteger(this.options.deadlineMs) ||
      this.options.deadlineMs < 1 ||
      this.options.deadlineMs > DEFAULT_DEADLINE_MS
    ) {
      throw new Error("The YouTube metadata deadline must be between 1 and 10000 ms.");
    }

    if (
      !Number.isInteger(this.options.connectTimeoutMs) ||
      this.options.connectTimeoutMs < 1 ||
      this.options.connectTimeoutMs > DEFAULT_CONNECT_TIMEOUT_MS
    ) {
      throw new Error("The YouTube connect timeout must be between 1 and 2000 ms.");
    }

    if (
      !Number.isInteger(this.options.maxAttempts) ||
      this.options.maxAttempts < 1 ||
      this.options.maxAttempts > 3
    ) {
      throw new Error("The YouTube metadata retry attempts must be between 1 and 3.");
    }
  }

  async getMetadata(videoId: string): Promise<YouTubeMetadataOutcome> {
    if (!isYouTubeVideoId(videoId)) {
      return { kind: "unknown", reason: "INVALID_VIDEO_ID" };
    }

    const deadlineAt = this.options.now() + this.options.deadlineMs;

    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
      const remainingMs = deadlineAt - this.options.now();

      if (remainingMs <= 0) {
        return { kind: "unknown", reason: "TIMEOUT" };
      }

      const controller = new AbortController();
      const deadlineTimeout = setTimeout(
        () => controller.abort(),
        remainingMs,
      );
      const connectTimeout = setTimeout(
        () => controller.abort(),
        Math.min(remainingMs, this.options.connectTimeoutMs),
      );

      try {
        const response = await this.options.fetchImplementation(
          createMetadataRequestUrl(videoId, this.options.apiKey),
          {
            headers: { Accept: "application/json" },
            method: "GET",
            redirect: "error",
            signal: controller.signal,
          },
        );
        clearTimeout(connectTimeout);

        if (response.ok) {
          try {
            return parseMetadataResponse(await response.json(), videoId);
          } catch {
            return { kind: "unknown", reason: "INVALID_RESPONSE" };
          }
        }

        if (!isRetryableStatus(response.status)) {
          return { kind: "unknown", reason: "REQUEST_REJECTED" };
        }

        if (attempt === this.options.maxAttempts) {
          return { kind: "unknown", reason: "RETRY_EXHAUSTED" };
        }

        const retryDelay = getRetryDelayMs(
          response.headers.get("retry-after"),
          attempt,
          this.options.now(),
        );

        if (!canRetryBeforeDeadline(retryDelay, deadlineAt, this.options.now)) {
          return { kind: "unknown", reason: "TIMEOUT" };
        }

        await this.options.sleep(retryDelay);
      } catch {
        const timedOut = controller.signal.aborted;

        if (deadlineAt - this.options.now() <= 0) {
          return { kind: "unknown", reason: "TIMEOUT" };
        }

        if (attempt === this.options.maxAttempts) {
          return {
            kind: "unknown",
            reason: timedOut ? "TIMEOUT" : "RETRY_EXHAUSTED",
          };
        }

        const retryDelay = getRetryDelayMs(null, attempt, this.options.now());

        if (!canRetryBeforeDeadline(retryDelay, deadlineAt, this.options.now)) {
          return { kind: "unknown", reason: "TIMEOUT" };
        }

        await this.options.sleep(retryDelay);
      } finally {
        clearTimeout(connectTimeout);
        clearTimeout(deadlineTimeout);
      }
    }

    return { kind: "unknown", reason: "RETRY_EXHAUSTED" };
  }
}

function createMetadataRequestUrl(videoId: string, apiKey: string): string {
  const url = new URL(YOUTUBE_VIDEOS_ENDPOINT);
  url.searchParams.set("part", "snippet,contentDetails,status");
  url.searchParams.set("id", videoId);
  url.searchParams.set(
    "fields",
    "items(id,snippet(title,channelId,channelTitle,publishedAt,thumbnails(maxres(url),standard(url),high(url),medium(url),default(url))),contentDetails(duration,regionRestriction),status(embeddable,privacyStatus,uploadStatus))",
  );
  url.searchParams.set("key", apiKey);
  return url.toString();
}

function parseMetadataResponse(
  payload: unknown,
  requestedVideoId: string,
): YouTubeMetadataOutcome {
  const root = asRecord(payload);
  const items = root ? root.items : undefined;

  if (!Array.isArray(items)) {
    return { kind: "unknown", reason: "INVALID_RESPONSE" };
  }

  if (items.length === 0) {
    return { kind: "unplayable", reason: "MISSING" };
  }

  if (items.length !== 1) {
    return { kind: "unknown", reason: "INVALID_RESPONSE" };
  }

  const item = asRecord(items[0]);
  const itemId = item?.id;
  const snippet = asRecord(item?.snippet);
  const status = asRecord(item?.status);
  const contentDetails = asRecord(item?.contentDetails);

  if (
    !item ||
    itemId !== requestedVideoId ||
    !status ||
    !contentDetails ||
    typeof status.embeddable !== "boolean" ||
    typeof status.privacyStatus !== "string" ||
    typeof status.uploadStatus !== "string" ||
    typeof contentDetails.duration !== "string"
  ) {
    return { kind: "unknown", reason: "INVALID_RESPONSE" };
  }

  const privacyOutcome = getPrivacyOutcome(status.privacyStatus);
  if (privacyOutcome) {
    return privacyOutcome;
  }

  const uploadOutcome = getUploadOutcome(status.uploadStatus);
  if (uploadOutcome) {
    return uploadOutcome;
  }

  if (!status.embeddable) {
    return { kind: "unplayable", reason: "NOT_EMBEDDABLE" };
  }

  const restrictionOutcome = getRestrictionOutcome(
    contentDetails.regionRestriction,
  );
  if (restrictionOutcome) {
    return restrictionOutcome;
  }

  const durationSeconds = parseYouTubeIso8601Duration(contentDetails.duration);

  if (durationSeconds === undefined) {
    return { kind: "unknown", reason: "INVALID_DURATION" };
  }

  const metadataSnippet = parseSnippet(snippet, requestedVideoId);

  if (!metadataSnippet) {
    return { kind: "unknown", reason: "INVALID_RESPONSE" };
  }

  return {
    kind: "playable",
    metadata: {
      videoId: requestedVideoId,
      ...metadataSnippet,
      durationSeconds,
      riskFlags: getYouTubeRiskFlags(durationSeconds),
      embeddable: true,
    },
  };
}

function parseSnippet(
  snippet: Record<string, unknown> | undefined,
  videoId: string,
):
  | {
      readonly title: string;
      readonly channelId: string;
      readonly channelTitle: string;
      readonly thumbnailUrl: string;
      readonly publishedAt: string;
    }
  | undefined {
  if (!snippet) {
    return undefined;
  }

  const title = normalizeMetadataText(snippet.title, MAX_TITLE_LENGTH);
  const channelId = normalizeChannelId(snippet.channelId);
  const channelTitle = normalizeMetadataText(
    snippet.channelTitle,
    MAX_TITLE_LENGTH,
  );
  const thumbnailUrl = selectThumbnailUrl(snippet.thumbnails, videoId);
  const publishedAt = normalizePublishedAt(snippet.publishedAt);

  if (!title || !channelId || !channelTitle || !thumbnailUrl || !publishedAt) {
    return undefined;
  }

  return { title, channelId, channelTitle, thumbnailUrl, publishedAt };
}

function normalizeMetadataText(
  value: unknown,
  maximumLength: number,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalized = value.trim();

  return normalized.length > 0 && normalized.length <= maximumLength
    ? normalized
    : undefined;
}

function normalizeChannelId(value: unknown): string | undefined {
  const channelId = normalizeMetadataText(value, MAX_CHANNEL_ID_LENGTH);

  return channelId && /^[A-Za-z0-9_-]+$/.test(channelId)
    ? channelId
    : undefined;
}

function selectThumbnailUrl(value: unknown, videoId: string): string | undefined {
  const thumbnails = asRecord(value);

  if (!thumbnails) {
    return undefined;
  }

  for (const quality of THUMBNAIL_QUALITIES) {
    const thumbnail = thumbnails[quality];

    if (thumbnail === undefined) {
      continue;
    }

    const url = asRecord(thumbnail)?.url;

    if (isYouTubeThumbnailUrl(url, videoId)) {
      return url;
    }
  }

  return undefined;
}

function isYouTubeThumbnailUrl(value: unknown, videoId: string): value is string {
  if (typeof value !== "string") {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "i.ytimg.com" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.pathname.startsWith(`/vi/${videoId}/`) ||
        url.pathname.startsWith(`/vi_webp/${videoId}/`))
    );
  } catch {
    return false;
  }
}

function normalizePublishedAt(value: unknown): string | undefined {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) {
    return undefined;
  }

  const timestamp = new Date(value);

  if (Number.isNaN(timestamp.getTime())) {
    return undefined;
  }

  const expectedIsoValue = value.includes(".")
    ? value.replace(
        /\.(\d{1,3})Z$/,
        (_, fraction: string) => `.${fraction.slice(0, 3).padEnd(3, "0")}Z`,
      )
    : value.replace("Z", ".000Z");

  return timestamp.toISOString() === expectedIsoValue
    ? timestamp.toISOString()
    : undefined;
}

function getPrivacyOutcome(
  privacyStatus: string,
): YouTubeMetadataOutcome | undefined {
  if (privacyStatus === "public" || privacyStatus === "unlisted") {
    return undefined;
  }

  if (privacyStatus === "private") {
    return { kind: "unplayable", reason: "PRIVATE" };
  }

  return { kind: "unknown", reason: "UNRECOGNIZED_PRIVACY_STATUS" };
}

function getUploadOutcome(
  uploadStatus: string,
): YouTubeMetadataOutcome | undefined {
  switch (uploadStatus) {
    case "processed":
      return undefined;
    case "failed":
      return { kind: "unplayable", reason: "UPLOAD_FAILED" };
    case "rejected":
      return { kind: "unplayable", reason: "UPLOAD_REJECTED" };
    case "deleted":
      return { kind: "unplayable", reason: "UPLOAD_DELETED" };
    case "uploaded":
      return { kind: "unknown", reason: "UPLOADING" };
    default:
      return { kind: "unknown", reason: "UNRECOGNIZED_UPLOAD_STATUS" };
  }
}

function getRestrictionOutcome(
  restriction: unknown,
): YouTubeMetadataOutcome | undefined {
  if (restriction === undefined) {
    return undefined;
  }

  const regionRestriction = asRecord(restriction);

  if (!regionRestriction) {
    return { kind: "unknown", reason: "INVALID_RESPONSE" };
  }

  for (const key of ["allowed", "blocked"] as const) {
    const regions = regionRestriction[key];

    if (regions === undefined) {
      continue;
    }

    if (!Array.isArray(regions) || regions.some((region) => typeof region !== "string")) {
      return { kind: "unknown", reason: "INVALID_RESPONSE" };
    }

    if (regions.length > 0) {
      return { kind: "unplayable", reason: "RESTRICTED" };
    }
  }

  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, unknown>;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function getRetryDelayMs(
  retryAfter: string | null,
  attempt: number,
  now: number,
): number {
  const retryAfterMs = parseRetryAfterMs(retryAfter, now);

  if (retryAfterMs !== undefined) {
    return retryAfterMs;
  }

  return Math.min(RETRY_BACKOFF_MS * 2 ** (attempt - 1), MAX_RETRY_BACKOFF_MS);
}

function parseRetryAfterMs(
  retryAfter: string | null,
  now: number,
): number | undefined {
  if (!retryAfter) {
    return undefined;
  }

  if (/^\d+$/.test(retryAfter)) {
    return Number(retryAfter) * 1_000;
  }

  const retryAt = Date.parse(retryAfter);

  if (Number.isNaN(retryAt)) {
    return undefined;
  }

  return Math.max(0, retryAt - now);
}

function canRetryBeforeDeadline(
  retryDelayMs: number,
  deadlineAt: number,
  now: () => number,
): boolean {
  return retryDelayMs < deadlineAt - now();
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

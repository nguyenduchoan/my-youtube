// @vitest-environment node

import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { LiveYouTubeMetadataAdapter } from "@/modules/youtube/live-adapter";

const videoId = "dQw4w9WgXcQ";
const testApiKey = `not-a-secret-test-key-${randomUUID()}`;

function metadataResponse(
  overrides: {
    readonly duration?: string;
    readonly embeddable?: boolean;
    readonly privacyStatus?: string;
    readonly uploadStatus?: string;
    readonly regionRestriction?: unknown;
    readonly title?: string;
    readonly channelId?: string;
    readonly channelTitle?: string;
    readonly thumbnailUrl?: string;
    readonly publishedAt?: string;
  } = {},
): Response {
  const defaultThumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return new Response(
    JSON.stringify({
      items: [
        {
          id: videoId,
          snippet: {
            title: overrides.title ?? "A valid video title",
            channelId: overrides.channelId ?? "UC1234567890abcdefghijk",
            channelTitle: overrides.channelTitle ?? "A valid channel",
            publishedAt: overrides.publishedAt ?? "2026-08-28T12:34:56Z",
            thumbnails: {
              high: { url: overrides.thumbnailUrl ?? defaultThumbnailUrl },
            },
          },
          contentDetails: {
            duration: overrides.duration ?? "PT3M1S",
            ...(overrides.regionRestriction === undefined
              ? {}
              : { regionRestriction: overrides.regionRestriction }),
          },
          status: {
            embeddable: overrides.embeddable ?? true,
            privacyStatus: overrides.privacyStatus ?? "public",
            uploadStatus: overrides.uploadStatus ?? "processed",
          },
        },
      ],
    }),
    { status: 200 },
  );
}

function createAdapter(fetchImplementation: typeof fetch, sleep = vi.fn()): {
  readonly adapter: LiveYouTubeMetadataAdapter;
  readonly sleep: ReturnType<typeof vi.fn>;
} {
  const adapter = new LiveYouTubeMetadataAdapter({
    apiKey: testApiKey,
    fetchImplementation,
    now: () => 0,
    sleep,
  });

  return { adapter, sleep };
}

describe("LiveYouTubeMetadataAdapter", () => {
  it("uses the fixed videos endpoint and returns minimal playable metadata", async () => {
    const fetchImplementation = vi.fn().mockResolvedValue(metadataResponse());
    const { adapter } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toEqual({
      kind: "playable",
      metadata: {
        videoId,
        title: "A valid video title",
        channelId: "UC1234567890abcdefghijk",
        channelTitle: "A valid channel",
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: "2026-08-28T12:34:56.000Z",
        durationSeconds: 181,
        riskFlags: [],
        embeddable: true,
      },
    });

    expect(fetchImplementation).toHaveBeenCalledOnce();
    const [requestUrl, requestOptions] = fetchImplementation.mock.calls[0];
    const url = new URL(String(requestUrl));

    expect(url.origin).toBe("https://www.googleapis.com");
    expect(url.pathname).toBe("/youtube/v3/videos");
    expect(url.searchParams.get("part")).toBe("snippet,contentDetails,status");
    expect(url.searchParams.get("id")).toBe(videoId);
    expect(url.searchParams.get("fields")).toBe(
      "items(id,snippet(title,channelId,channelTitle,publishedAt,thumbnails(maxres(url),standard(url),high(url),medium(url),default(url))),contentDetails(duration,regionRestriction),status(embeddable,privacyStatus,uploadStatus))",
    );
    expect(url.searchParams.get("key")).toBe(testApiKey);
    expect(requestOptions).toMatchObject({ method: "GET", redirect: "error" });
    expect(requestOptions.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [{ privacyStatus: "private" }, { kind: "unplayable", reason: "PRIVATE" }],
    [{ embeddable: false }, { kind: "unplayable", reason: "NOT_EMBEDDABLE" }],
    [
      { uploadStatus: "rejected" },
      { kind: "unplayable", reason: "UPLOAD_REJECTED" },
    ],
    [
      { regionRestriction: { blocked: ["US"] } },
      { kind: "unplayable", reason: "RESTRICTED" },
    ],
    [{ uploadStatus: "uploaded" }, { kind: "unknown", reason: "UPLOADING" }],
    [
      { duration: "not-an-iso-duration" },
      { kind: "unknown", reason: "INVALID_DURATION" },
    ],
    [{ title: "   " }, { kind: "unknown", reason: "INVALID_RESPONSE" }],
    [
      { title: "x".repeat(201) },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { channelId: "not a channel id" },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { channelTitle: "   " },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { thumbnailUrl: `http://i.ytimg.com/vi/${videoId}/hqdefault.jpg` },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { thumbnailUrl: `https://evil.example/vi/${videoId}/hqdefault.jpg` },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { thumbnailUrl: `https://i.ytimg.com/vi/another-id/hqdefault.jpg` },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
    [
      { publishedAt: "2026-02-30T12:34:56Z" },
      { kind: "unknown", reason: "INVALID_RESPONSE" },
    ],
  ] as const)("fails closed for %#", async (overrides, expected) => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValue(metadataResponse(overrides));
    const { adapter } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toEqual(expected);
  });

  it("classifies a missing video without retrying", async () => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    const { adapter, sleep } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toEqual({
      kind: "unplayable",
      reason: "MISSING",
    });
    expect(fetchImplementation).toHaveBeenCalledOnce();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a transient response with bounded exponential backoff", async () => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(metadataResponse());
    const { adapter, sleep } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toMatchObject({
      kind: "playable",
    });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  it("retries a transient network failure", async () => {
    const fetchImplementation = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(metadataResponse());
    const { adapter, sleep } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toMatchObject({
      kind: "playable",
    });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  it("honors Retry-After within the bounded request deadline", async () => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "2" } }),
      )
      .mockResolvedValueOnce(metadataResponse());
    const { adapter, sleep } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toMatchObject({
      kind: "playable",
    });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2_000);
  });

  it("does not retry terminal client errors", async () => {
    const fetchImplementation = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 403 }));
    const { adapter, sleep } = createAdapter(fetchImplementation);

    await expect(adapter.getMetadata(videoId)).resolves.toEqual({
      kind: "unknown",
      reason: "REQUEST_REJECTED",
    });
    expect(fetchImplementation).toHaveBeenCalledOnce();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("enforces the request deadline when native fetch does not resolve", async () => {
    const fetchImplementation: typeof fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation timed out.", "AbortError"));
          });
        }),
    );
    const adapter = new LiveYouTubeMetadataAdapter({
      apiKey: testApiKey,
      fetchImplementation,
      deadlineMs: 5,
      connectTimeoutMs: 5,
      maxAttempts: 1,
    });

    await expect(adapter.getMetadata(videoId)).resolves.toEqual({
      kind: "unknown",
      reason: "TIMEOUT",
    });
  });
});

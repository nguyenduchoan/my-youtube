// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import type {
  UpdateVideoMetadataIfVersionMatchesInput,
} from "@/server/persistence/repository";
import type { EligibleChildVideo, Video } from "@/server/persistence/types";
import type { YouTubeMetadataOutcome } from "@/modules/youtube/types";

import {
  createChildLibraryService,
  METADATA_TTL_MS,
  type ChildLibraryRepository,
} from "./service";

const now = new Date("2026-08-28T12:00:00.000Z");
const scope = {
  householdId: "household-a",
  childProfileId: "child-a",
  sourceVideoId: "source-video-a",
};

function eligibleVideo(
  overrides: Partial<EligibleChildVideo> = {},
): EligibleChildVideo {
  return {
    sourceVideoId: scope.sourceVideoId,
    videoId: "video-row-a",
    youtubeVideoId: "FAKEvideo01",
    title: "A safe title",
    channelId: "UCfakechannel00000000000",
    channelTitle: "A safe channel",
    thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
    durationSeconds: 181,
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    version: 4,
    metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
    ...overrides,
  };
}

function updatedVideo(): Video {
  return {
    id: "video-row-a",
    youtubeVideoId: "FAKEvideo01",
    title: "A safe title",
    channelId: "UCfakechannel00000000000",
    channelTitle: "A safe channel",
    thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
    durationSeconds: 181,
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    embeddable: true,
    playability: "PLAYABLE",
    metadataCheckedAt: now,
    metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
    version: 5,
    createdAt: now,
    updatedAt: now,
  };
}

function playableOutcome(): YouTubeMetadataOutcome {
  return {
    kind: "playable",
    metadata: {
      videoId: "FAKEvideo01",
      title: "Refreshed title",
      channelId: "UCfakechannel00000000000",
      channelTitle: "Refreshed channel",
      thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
      publishedAt: "2026-01-01T00:00:00.000Z",
      durationSeconds: 181,
      riskFlags: [],
      embeddable: true,
    },
  };
}

function createDependencies() {
  const repository = {
    listEligibleChildVideos: vi.fn().mockResolvedValue([]),
    getEligibleChildVideo: vi.fn().mockResolvedValue(null),
    updateVideoMetadataIfVersionMatches: vi.fn().mockResolvedValue(updatedVideo()),
  } satisfies ChildLibraryRepository;
  const youtubeMetadata = {
    getMetadata: vi.fn().mockResolvedValue(playableOutcome()),
  };

  return { repository, youtubeMetadata };
}

describe("child library service", () => {
  it("uses a 24-hour metadata freshness TTL", () => {
    expect(METADATA_TTL_MS).toBe(24 * 60 * 60 * 1_000);
  });

  it("returns a bounded finite list from the canonical household-scoped query", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.listEligibleChildVideos.mockResolvedValue([
      eligibleVideo(),
      eligibleVideo({ sourceVideoId: "source-video-b" }),
    ]);
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(
      service.listEligibleVideos({
        householdId: scope.householdId,
        childProfileId: scope.childProfileId,
        limit: 1,
      }),
    ).resolves.toEqual([
      {
        sourceVideoId: scope.sourceVideoId,
        title: "A safe title",
        channelTitle: "A safe channel",
        thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
        durationSeconds: 181,
        publishedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    expect(repository.listEligibleChildVideos).toHaveBeenCalledWith({
      householdId: scope.householdId,
      childProfileId: scope.childProfileId,
      limit: 1,
    });
    expect(repository.getEligibleChildVideo).not.toHaveBeenCalled();
    expect(repository.updateVideoMetadataIfVersionMatches).not.toHaveBeenCalled();
    expect(youtubeMetadata.getMetadata).not.toHaveBeenCalled();
  });

  it.each([0, 101, 1.5, Number.NaN])("rejects invalid list limit %s", async (limit) => {
    const { repository, youtubeMetadata } = createDependencies();
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(
      service.listEligibleVideos({
        householdId: scope.householdId,
        childProfileId: scope.childProfileId,
        limit,
      }),
    ).rejects.toThrow("Page limit must be an integer between 1 and 100.");

    expect(repository.listEligibleChildVideos).not.toHaveBeenCalled();
  });

  it("authorizes fresh metadata without calling the adapter", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo.mockResolvedValue(eligibleVideo());
    const service = createChildLibraryService({ repository, youtubeMetadata });

    const result = await service.authorizeWatch({ ...scope, now });

    expect(result).toEqual({
      authorized: true,
      video: {
        sourceVideoId: scope.sourceVideoId,
        youtubeVideoId: "FAKEvideo01",
        title: "A safe title",
        channelTitle: "A safe channel",
        thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
        durationSeconds: 181,
        publishedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    expect(youtubeMetadata.getMetadata).not.toHaveBeenCalled();
    expect(repository.updateVideoMetadataIfVersionMatches).not.toHaveBeenCalled();
  });

  it("refreshes stale metadata outside persistence, then re-queries canonical eligibility", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    const callOrder: string[] = [];
    const staleVideo = eligibleVideo({
      metadataFreshUntil: new Date(now.getTime() - 1),
    });
    const refreshedVideo = eligibleVideo({
      title: "Refreshed title",
      channelTitle: "Refreshed channel",
      metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
      version: 5,
    });

    repository.getEligibleChildVideo
      .mockImplementationOnce(async () => {
        callOrder.push("canonical-before");
        return staleVideo;
      })
      .mockImplementationOnce(async () => {
        callOrder.push("canonical-after");
        return refreshedVideo;
      });
    youtubeMetadata.getMetadata.mockImplementationOnce(async () => {
      callOrder.push("adapter");
      return playableOutcome();
    });
    repository.updateVideoMetadataIfVersionMatches.mockImplementationOnce(
      async (input: UpdateVideoMetadataIfVersionMatchesInput) => {
        callOrder.push("persist");
        expect(input).toMatchObject({
          videoId: "video-row-a",
          expectedVersion: 4,
          playability: "PLAYABLE",
          metadataCheckedAt: now,
          metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
        });
        return updatedVideo();
      },
    );
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toMatchObject({
      authorized: true,
      video: { title: "Refreshed title" },
    });

    expect(callOrder).toEqual([
      "canonical-before",
      "adapter",
      "persist",
      "canonical-after",
    ]);
  });

  it("refreshes when metadata freshness is missing", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo
      .mockResolvedValueOnce(eligibleVideo({ metadataFreshUntil: null }))
      .mockResolvedValueOnce(
        eligibleVideo({
          metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
          version: 5,
        }),
      );
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toMatchObject({
      authorized: true,
    });

    expect(youtubeMetadata.getMetadata).toHaveBeenCalledWith("FAKEvideo01");
    expect(repository.updateVideoMetadataIfVersionMatches).toHaveBeenCalledTimes(1);
  });

  it("fails closed and persists unplayable state so canonical lists exclude it", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo
      .mockResolvedValueOnce(
        eligibleVideo({ metadataFreshUntil: new Date(now.getTime() - 1) }),
      )
      .mockResolvedValueOnce(null);
    youtubeMetadata.getMetadata.mockResolvedValueOnce({
      kind: "unplayable",
      reason: "NOT_EMBEDDABLE",
    });
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toEqual({
      authorized: false,
    });
    expect(repository.updateVideoMetadataIfVersionMatches).toHaveBeenCalledWith(
      expect.objectContaining({
        playability: "UNPLAYABLE",
        embeddable: false,
        metadataCheckedAt: now,
        metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
      }),
    );
    expect(repository.getEligibleChildVideo).toHaveBeenCalledTimes(2);
  });

  it.each([
    "pending",
    "rejected",
    "revoked",
    "cross-household",
    "unplayable",
  ])("returns the same generic denial for canonical %s absence", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toEqual({
      authorized: false,
    });

    expect(repository.getEligibleChildVideo).toHaveBeenCalledWith(scope);
    expect(youtubeMetadata.getMetadata).not.toHaveBeenCalled();
    expect(repository.updateVideoMetadataIfVersionMatches).not.toHaveBeenCalled();
  });

  it("fails closed for an unknown adapter outcome without exposing its reason", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo.mockResolvedValue(
      eligibleVideo({ metadataFreshUntil: new Date(now.getTime() - 1) }),
    );
    youtubeMetadata.getMetadata.mockResolvedValueOnce({
      kind: "unknown",
      reason: "TIMEOUT",
    });
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toEqual({
      authorized: false,
    });
    expect(repository.updateVideoMetadataIfVersionMatches).not.toHaveBeenCalled();
  });

  it("fails closed on a metadata compare-and-swap conflict", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo.mockResolvedValue(
      eligibleVideo({ metadataFreshUntil: new Date(now.getTime() - 1) }),
    );
    repository.updateVideoMetadataIfVersionMatches.mockResolvedValueOnce(null);
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toEqual({
      authorized: false,
    });
    expect(repository.getEligibleChildVideo).toHaveBeenCalledTimes(2);
  });

  it("uses a newer fresh canonical result after losing a metadata compare-and-swap", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo
      .mockResolvedValueOnce(
        eligibleVideo({ metadataFreshUntil: new Date(now.getTime() - 1) }),
      )
      .mockResolvedValueOnce(
        eligibleVideo({
          title: "Concurrent fresh title",
          metadataFreshUntil: new Date(now.getTime() + METADATA_TTL_MS),
          version: 5,
        }),
      );
    repository.updateVideoMetadataIfVersionMatches.mockResolvedValueOnce(null);
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await expect(service.authorizeWatch({ ...scope, now })).resolves.toMatchObject({
      authorized: true,
      video: { title: "Concurrent fresh title" },
    });
    expect(repository.getEligibleChildVideo).toHaveBeenCalledTimes(2);
  });

  it("delegates the server-resolved household scope to the canonical query", async () => {
    const { repository, youtubeMetadata } = createDependencies();
    repository.getEligibleChildVideo.mockResolvedValue(eligibleVideo());
    const service = createChildLibraryService({ repository, youtubeMetadata });

    await service.authorizeWatch({
      householdId: "household-b",
      childProfileId: "child-b",
      sourceVideoId: "source-video-b",
      now,
    });

    expect(repository.getEligibleChildVideo).toHaveBeenCalledWith({
      householdId: "household-b",
      childProfileId: "child-b",
      sourceVideoId: "source-video-b",
    });
  });
});

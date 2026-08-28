import "server-only";

import type { UpdateVideoMetadataIfVersionMatchesInput } from "@/server/persistence/repository";
import {
  requirePageLimit,
  type EligibleChildVideo,
  type Video,
} from "@/server/persistence/types";
import type {
  PlayableYouTubeVideoMetadata,
  YouTubeMetadataPort,
} from "@/modules/youtube/types";

export const METADATA_TTL_MS = 24 * 60 * 60 * 1_000;

/**
 * This scope must be resolved by server-side session authorization. Never build it
 * from client-provided household or child profile identifiers.
 */
export interface ServerResolvedChildLibraryScope {
  readonly householdId: string;
  readonly childProfileId: string;
}

export interface ListEligibleVideosInput extends ServerResolvedChildLibraryScope {
  readonly limit?: number;
}

export interface AuthorizeWatchInput extends ServerResolvedChildLibraryScope {
  readonly sourceVideoId: string;
  readonly now: Date;
}

export interface ChildLibraryVideoCard {
  readonly sourceVideoId: string;
  readonly title: string | null;
  readonly channelTitle: string | null;
  readonly thumbnailUrl: string | null;
  readonly durationSeconds: number | null;
  readonly publishedAt: Date | null;
}

export interface AuthorizedWatch {
  readonly authorized: true;
  readonly video: {
    readonly sourceVideoId: string;
    readonly youtubeVideoId: string;
    readonly title: string | null;
    readonly channelTitle: string | null;
    readonly thumbnailUrl: string | null;
    readonly durationSeconds: number | null;
    readonly publishedAt: Date | null;
  };
}

export interface DeniedWatch {
  readonly authorized: false;
}

export type WatchAuthorization = AuthorizedWatch | DeniedWatch;

export interface ChildLibraryRepository {
  listEligibleChildVideos(
    scope: ServerResolvedChildLibraryScope & { readonly limit: number },
  ): Promise<readonly EligibleChildVideo[]>;
  getEligibleChildVideo(
    scope: ServerResolvedChildLibraryScope & { readonly sourceVideoId: string },
  ): Promise<EligibleChildVideo | null>;
  updateVideoMetadataIfVersionMatches(
    input: UpdateVideoMetadataIfVersionMatchesInput,
  ): Promise<Video | null>;
}

export interface ChildLibraryServiceDependencies {
  readonly repository: ChildLibraryRepository;
  readonly youtubeMetadata: YouTubeMetadataPort;
}

export interface ChildLibraryService {
  listEligibleVideos(
    input: ListEligibleVideosInput,
  ): Promise<readonly ChildLibraryVideoCard[]>;
  authorizeWatch(input: AuthorizeWatchInput): Promise<WatchAuthorization>;
}

const deniedWatch: DeniedWatch = { authorized: false };

export function createChildLibraryService({
  repository,
  youtubeMetadata,
}: ChildLibraryServiceDependencies): ChildLibraryService {
  return {
    async listEligibleVideos({
      householdId,
      childProfileId,
      limit,
    }): Promise<readonly ChildLibraryVideoCard[]> {
      const boundedLimit = requirePageLimit(limit);
      const videos = await repository.listEligibleChildVideos({
        householdId,
        childProfileId,
        limit: boundedLimit,
      });

      return videos.slice(0, boundedLimit).map(toChildLibraryVideoCard);
    },

    async authorizeWatch({
      householdId,
      childProfileId,
      sourceVideoId,
      now,
    }): Promise<WatchAuthorization> {
      if (!isValidDate(now)) {
        return deniedWatch;
      }

      const scope = { householdId, childProfileId, sourceVideoId };
      const initialVideo = await getCanonicalEligibleVideo(repository, scope);

      if (!initialVideo) {
        return deniedWatch;
      }

      if (isMetadataFresh(initialVideo.metadataFreshUntil, now)) {
        return toAuthorizedWatch(initialVideo);
      }

      // The adapter call is deliberately outside persistence and any transaction.
      const outcome = await getMetadataSafely(
        youtubeMetadata,
        initialVideo.youtubeVideoId,
      );

      if (!outcome) {
        return deniedWatch;
      }

      if (outcome.kind === "unknown") {
        return deniedWatch;
      }

      if (outcome.kind === "unplayable") {
        const unplayableUpdate = createUnplayableMetadataUpdate(initialVideo, now);

        if (!unplayableUpdate) {
          return deniedWatch;
        }

        const updatedVideo = await updateMetadataSafely(repository, unplayableUpdate);

        if (!updatedVideo) {
          return authorizeFreshCanonicalWatch(repository, scope, now);
        }

        await getCanonicalEligibleVideo(repository, scope);
        return deniedWatch;
      }

      const playableUpdate = createPlayableMetadataUpdate(
        initialVideo,
        outcome.metadata,
        now,
      );

      if (!playableUpdate) {
        return deniedWatch;
      }

      await updateMetadataSafely(repository, playableUpdate);
      return authorizeFreshCanonicalWatch(repository, scope, now);
    },
  };
}

function toChildLibraryVideoCard(
  video: EligibleChildVideo,
): ChildLibraryVideoCard {
  return {
    sourceVideoId: video.sourceVideoId,
    title: video.title,
    channelTitle: video.channelTitle,
    thumbnailUrl: video.thumbnailUrl,
    durationSeconds: video.durationSeconds,
    publishedAt: video.publishedAt,
  };
}

function toAuthorizedWatch(video: EligibleChildVideo): AuthorizedWatch {
  return {
    authorized: true,
    video: {
      sourceVideoId: video.sourceVideoId,
      youtubeVideoId: video.youtubeVideoId,
      title: video.title,
      channelTitle: video.channelTitle,
      thumbnailUrl: video.thumbnailUrl,
      durationSeconds: video.durationSeconds,
      publishedAt: video.publishedAt,
    },
  };
}

function isMetadataFresh(freshUntil: Date | null, now: Date): boolean {
  return (
    freshUntil !== null &&
    isValidDate(freshUntil) &&
    freshUntil.getTime() >= now.getTime()
  );
}

function isValidDate(value: Date): boolean {
  return Number.isFinite(value.getTime());
}

async function getCanonicalEligibleVideo(
  repository: ChildLibraryRepository,
  scope: ServerResolvedChildLibraryScope & { readonly sourceVideoId: string },
): Promise<EligibleChildVideo | null> {
  try {
    return await repository.getEligibleChildVideo(scope);
  } catch {
    return null;
  }
}

async function authorizeFreshCanonicalWatch(
  repository: ChildLibraryRepository,
  scope: ServerResolvedChildLibraryScope & { readonly sourceVideoId: string },
  now: Date,
): Promise<WatchAuthorization> {
  const video = await getCanonicalEligibleVideo(repository, scope);

  return video && isMetadataFresh(video.metadataFreshUntil, now)
    ? toAuthorizedWatch(video)
    : deniedWatch;
}

async function getMetadataSafely(
  youtubeMetadata: YouTubeMetadataPort,
  videoId: string,
) {
  try {
    return await youtubeMetadata.getMetadata(videoId);
  } catch {
    return null;
  }
}

async function updateMetadataSafely(
  repository: ChildLibraryRepository,
  input: UpdateVideoMetadataIfVersionMatchesInput,
): Promise<Video | null> {
  try {
    return await repository.updateVideoMetadataIfVersionMatches(input);
  } catch {
    return null;
  }
}

function createPlayableMetadataUpdate(
  video: EligibleChildVideo,
  metadata: PlayableYouTubeVideoMetadata,
  now: Date,
): UpdateVideoMetadataIfVersionMatchesInput | null {
  if (metadata.videoId !== video.youtubeVideoId) {
    return null;
  }

  const publishedAt = new Date(metadata.publishedAt);
  const metadataFreshUntil = createMetadataFreshUntil(now);

  if (!isValidDate(publishedAt) || !metadataFreshUntil) {
    return null;
  }

  return {
    videoId: video.videoId,
    expectedVersion: video.version,
    title: metadata.title,
    channelId: metadata.channelId,
    channelTitle: metadata.channelTitle,
    thumbnailUrl: metadata.thumbnailUrl,
    durationSeconds: metadata.durationSeconds,
    publishedAt,
    embeddable: metadata.embeddable,
    playability: "PLAYABLE",
    metadataCheckedAt: new Date(now),
    metadataFreshUntil,
  };
}

function createUnplayableMetadataUpdate(
  video: EligibleChildVideo,
  now: Date,
): UpdateVideoMetadataIfVersionMatchesInput | null {
  const metadataFreshUntil = createMetadataFreshUntil(now);

  if (!metadataFreshUntil) {
    return null;
  }

  return {
    videoId: video.videoId,
    expectedVersion: video.version,
    title: video.title,
    channelId: video.channelId,
    channelTitle: video.channelTitle,
    thumbnailUrl: video.thumbnailUrl,
    durationSeconds: video.durationSeconds,
    publishedAt: video.publishedAt,
    embeddable: false,
    playability: "UNPLAYABLE",
    metadataCheckedAt: new Date(now),
    metadataFreshUntil,
  };
}

function createMetadataFreshUntil(now: Date): Date | null {
  const freshUntilMilliseconds = now.getTime() + METADATA_TTL_MS;

  return Number.isFinite(freshUntilMilliseconds)
    ? new Date(freshUntilMilliseconds)
    : null;
}

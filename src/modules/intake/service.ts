import "server-only";

import { z } from "zod";

import {
  createIdempotencyFingerprint,
  resolveIdempotency,
} from "@/modules/review/idempotency";
import { getYouTubeRiskFlags } from "@/modules/youtube/duration";
import { parseYouTubeVideoInput } from "@/modules/youtube/parser";
import type {
  PlayableYouTubeVideoMetadata,
  YouTubeMetadataPort,
} from "@/modules/youtube/types";
import type {
  completeIdempotencyReservation,
  DatabaseExecutor,
  insertAuditEvent,
  releaseIdempotencyReservation,
  reserveIdempotencyRequest,
  upsertPendingVideoIntake,
  VideoIntakeUpsertResult,
} from "@/server/persistence/repository";
import type {
  IdempotencyRecord,
  JsonObject,
} from "@/server/persistence/types";

const idempotencyKeyPattern = /^[A-Za-z0-9_-]{1,128}$/;
const requestIdPattern = /^[A-Za-z0-9_-]{16,128}$/;
const metadataFreshnessMs = 15 * 60 * 1000;
const idempotencyLeaseMs = 30 * 1000;

const addVideoInputSchema = z
  .object({
    householdId: z.string().uuid(),
    parentUserId: z.string().uuid(),
    rawVideoInput: z.string().min(1).max(2048),
    idempotencyKey: z.string().regex(idempotencyKeyPattern),
    requestId: z.string().regex(requestIdPattern),
  })
  .strict();

export interface TransactionRunner {
  <T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
}

export interface AddVideoRepository {
  completeIdempotencyReservation: typeof completeIdempotencyReservation;
  insertAuditEvent: typeof insertAuditEvent;
  releaseIdempotencyReservation: typeof releaseIdempotencyReservation;
  reserveIdempotencyRequest: typeof reserveIdempotencyRequest;
  upsertPendingVideoIntake: typeof upsertPendingVideoIntake;
}

export interface AddVideoServiceDependencies {
  readonly repository: AddVideoRepository;
  readonly runInTransaction: TransactionRunner;
  readonly youtubeMetadata: YouTubeMetadataPort;
  readonly now?: () => Date;
}

export interface ServiceResponse {
  readonly status: number;
  readonly body: JsonObject;
}

interface ValidatedAddVideoInput {
  readonly householdId: string;
  readonly parentUserId: string;
  readonly rawVideoInput: string;
  readonly idempotencyKey: string;
  readonly requestId: string;
}

function invalidRequestResponse(): ServiceResponse {
  return { status: 400, body: { code: "INVALID_REQUEST" } };
}

function idempotencyConflictResponse(): ServiceResponse {
  return { status: 409, body: { code: "IDEMPOTENCY_KEY_REUSED" } };
}

function requestInProgressResponse(): ServiceResponse {
  return { status: 409, body: { code: "REQUEST_IN_PROGRESS" } };
}

function unavailableVideoResponse(): ServiceResponse {
  return { status: 422, body: { code: "VIDEO_UNAVAILABLE" } };
}

function metadataUnavailableResponse(): ServiceResponse {
  return { status: 503, body: { code: "METADATA_UNAVAILABLE" } };
}

function resolveStoredResponse(
  stored: IdempotencyRecord | null,
  operation: "ADD_VIDEO",
  requestFingerprint: string,
): ServiceResponse | null {
  const resolution = resolveIdempotency(
    stored
      ? {
          operation: stored.operation,
          requestHash: stored.requestFingerprint,
        }
      : undefined,
    { operation, requestHash: requestFingerprint },
  );

  if (resolution.decision === "replay" && stored) {
    return {
      status: stored.responseStatus === 201 ? 200 : stored.responseStatus,
      body: { ...stored.responseBody, replayed: true },
    };
  }

  return resolution.decision === "conflict"
    ? idempotencyConflictResponse()
    : null;
}

function isYouTubeThumbnailUrl(value: string, videoId: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "i.ytimg.com" &&
      url.pathname.startsWith(`/vi/${videoId}/`) &&
      !/\s/.test(value)
    );
  } catch {
    return false;
  }
}

function isNonBlankString(value: unknown, maximumLength: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
  );
}

function isPlayableMetadataForVideo(
  metadata: PlayableYouTubeVideoMetadata,
  videoId: string,
): boolean {
  if (
    metadata.videoId !== videoId ||
    !isNonBlankString(metadata.title, 200) ||
    !isNonBlankString(metadata.channelId, 255) ||
    !isNonBlankString(metadata.channelTitle, 200) ||
    !isYouTubeThumbnailUrl(metadata.thumbnailUrl, videoId) ||
    !Number.isSafeInteger(metadata.durationSeconds) ||
    metadata.durationSeconds < 0 ||
    metadata.embeddable !== true ||
    !Number.isFinite(Date.parse(metadata.publishedAt))
  ) {
    return false;
  }

  const expectedRiskFlags = getYouTubeRiskFlags(metadata.durationSeconds);

  return (
    metadata.riskFlags.length === expectedRiskFlags.length &&
    metadata.riskFlags.every((flag, index) => flag === expectedRiskFlags[index])
  );
}

function formatDate(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function intakeOutcome(item: VideoIntakeUpsertResult): string {
  if (item.review.revokedAt) {
    return "REVOKED";
  }

  return item.review.reviewStatus;
}

function videoIntakeResponse(item: VideoIntakeUpsertResult): ServiceResponse {
  return {
    status: item.intakeCreated ? 201 : 200,
    body: {
      outcome: intakeOutcome(item),
      created: item.intakeCreated,
      sourceVideoId: item.sourceVideo.id,
      review: {
        status: item.review.reviewStatus,
        version: item.review.version,
        riskFlags: [...item.review.riskFlags],
      },
      video: {
        youtubeVideoId: item.video.youtubeVideoId,
        title: item.video.title,
        channelId: item.video.channelId,
        channelTitle: item.video.channelTitle,
        thumbnailUrl: item.video.thumbnailUrl,
        durationSeconds: item.video.durationSeconds,
        publishedAt: formatDate(item.video.publishedAt),
        embeddable: item.video.embeddable,
        playability: item.video.playability,
      },
    },
  };
}

export function createAddVideoService(dependencies: AddVideoServiceDependencies): {
  execute(input: unknown): Promise<ServiceResponse>;
} {
  const now = dependencies.now ?? (() => new Date());

  return {
    async execute(input: unknown): Promise<ServiceResponse> {
      const parsedInput = addVideoInputSchema.safeParse(input);

      if (!parsedInput.success) {
        return invalidRequestResponse();
      }

      const request: ValidatedAddVideoInput = parsedInput.data;
      const parsedVideo = parseYouTubeVideoInput(request.rawVideoInput);

      if (!parsedVideo.ok) {
        return invalidRequestResponse();
      }

      const fingerprint = createIdempotencyFingerprint("ADD_VIDEO", {
        videoId: parsedVideo.videoId,
      });
      const idempotencyLookup = {
        householdId: request.householdId,
        actorParentUserId: request.parentUserId,
        operation: "ADD_VIDEO" as const,
        idempotencyKey: request.idempotencyKey,
      };
      const reservationStartedAt = now();

      if (!Number.isFinite(reservationStartedAt.getTime())) {
        throw new Error("Service clock returned an invalid time.");
      }

      const leaseExpiresAt = new Date(
        reservationStartedAt.getTime() + idempotencyLeaseMs,
      );
      const reservation = await dependencies.runInTransaction((executor) =>
        dependencies.repository.reserveIdempotencyRequest(executor, {
          ...idempotencyLookup,
          requestFingerprint: fingerprint.requestHash,
          now: reservationStartedAt,
          leaseExpiresAt,
        }),
      );

      if (reservation.decision === "completed") {
        return resolveStoredResponse(
          reservation.record,
          "ADD_VIDEO",
          fingerprint.requestHash,
        ) ?? idempotencyConflictResponse();
      }

      if (reservation.decision === "conflict") {
        return idempotencyConflictResponse();
      }

      if (reservation.decision === "in_progress") {
        return requestInProgressResponse();
      }

      const ownedReservation = {
        ...idempotencyLookup,
        requestFingerprint: fingerprint.requestHash,
        reservationToken: reservation.reservationToken,
      };
      let metadataOutcome;

      try {
        metadataOutcome = await dependencies.youtubeMetadata.getMetadata(
          parsedVideo.videoId,
        );
      } catch {
        await dependencies.runInTransaction((executor) =>
          dependencies.repository.releaseIdempotencyReservation(
            executor,
            ownedReservation,
          ),
        );
        return metadataUnavailableResponse();
      }

      if (metadataOutcome.kind === "unplayable") {
        await dependencies.runInTransaction((executor) =>
          dependencies.repository.releaseIdempotencyReservation(
            executor,
            ownedReservation,
          ),
        );
        return unavailableVideoResponse();
      }

      if (
        metadataOutcome.kind !== "playable" ||
        !isPlayableMetadataForVideo(metadataOutcome.metadata, parsedVideo.videoId)
      ) {
        await dependencies.runInTransaction((executor) =>
          dependencies.repository.releaseIdempotencyReservation(
            executor,
            ownedReservation,
          ),
        );
        return metadataUnavailableResponse();
      }

      const checkedAt = now();

      if (!Number.isFinite(checkedAt.getTime())) {
        throw new Error("Service clock returned an invalid time.");
      }

      const metadataFreshUntil = new Date(
        checkedAt.getTime() + metadataFreshnessMs,
      );

      return dependencies.runInTransaction(async (executor) => {
        const item = await dependencies.repository.upsertPendingVideoIntake(
          executor,
          {
            householdId: request.householdId,
            submittedByParentUserId: request.parentUserId,
            youtubeVideoId: metadataOutcome.metadata.videoId,
            title: metadataOutcome.metadata.title,
            channelId: metadataOutcome.metadata.channelId,
            channelTitle: metadataOutcome.metadata.channelTitle,
            thumbnailUrl: metadataOutcome.metadata.thumbnailUrl,
            durationSeconds: metadataOutcome.metadata.durationSeconds,
            publishedAt: new Date(metadataOutcome.metadata.publishedAt),
            embeddable: true,
            playability: "PLAYABLE",
            metadataCheckedAt: checkedAt,
            metadataFreshUntil,
          },
        );
        const response = videoIntakeResponse(item);
        const idempotencyRecord =
          await dependencies.repository.completeIdempotencyReservation(executor, {
            ...ownedReservation,
            responseStatus: response.status,
            responseBody: response.body,
          });

        if (!idempotencyRecord) {
          throw new Error("Idempotency reservation ownership was lost.");
        }

        await dependencies.repository.insertAuditEvent(executor, {
          householdId: request.householdId,
          actorParentUserId: request.parentUserId,
          action: item.intakeCreated
            ? "VIDEO_INTAKE_CREATED"
            : "VIDEO_INTAKE_REUSED",
          resourceType: "SOURCE_VIDEO",
          resourceId: item.sourceVideo.id,
          requestId: request.requestId,
          outcome: "SUCCESS",
        });

        return response;
      });
    },
  };
}

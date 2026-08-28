import "server-only";

import { createChildLibraryRepository } from "@/modules/child-library/repository";
import {
  createChildLibraryService,
  type ChildLibraryService,
} from "@/modules/child-library/service";
import {
  createAddVideoService,
  type AddVideoRepository,
} from "@/modules/intake/service";
import {
  createReviewService,
  type ReviewRepository,
} from "@/modules/review/service";
import { getYouTubeMetadataAdapter } from "@/modules/youtube/create-adapter";
import {
  withDatabaseExecutor,
  withDatabaseTransaction,
} from "@/server/database";
import {
  completeIdempotencyReservation,
  findIdempotencyRecord,
  getReviewQueueItem,
  insertAuditEvent,
  insertIdempotencyRecord,
  listParentLibraryItems,
  listPendingReviewQueue,
  lockIdempotencyRecord,
  releaseIdempotencyReservation,
  reserveIdempotencyRequest,
  updateVideoReviewConditionally,
  upsertPendingVideoIntake,
} from "@/server/persistence/repository";
import type {
  DatabaseExecutor,
} from "@/server/persistence/repository";
import type { ReviewQueueItem } from "@/server/persistence/types";

const addVideoRepository: AddVideoRepository = {
  completeIdempotencyReservation,
  insertAuditEvent,
  releaseIdempotencyReservation,
  reserveIdempotencyRequest,
  upsertPendingVideoIntake,
};

const reviewRepository: ReviewRepository = {
  findIdempotencyRecord,
  getReviewQueueItem,
  insertAuditEvent,
  insertIdempotencyRecord,
  lockIdempotencyRecord,
  updateVideoReviewConditionally,
};

async function getDatabaseExecutor(): Promise<DatabaseExecutor> {
  return withDatabaseExecutor(async (executor) => executor);
}

export async function createAddVideoServiceForRequest() {
  return createAddVideoService({
    repository: addVideoRepository,
    runInTransaction: withDatabaseTransaction,
    youtubeMetadata: getYouTubeMetadataAdapter(),
  });
}

export function createReviewServiceForRequest() {
  return createReviewService({
    repository: reviewRepository,
    runInTransaction: withDatabaseTransaction,
  });
}

export async function createChildLibraryServiceForRequest(): Promise<ChildLibraryService> {
  const executor = await getDatabaseExecutor();

  return createChildLibraryService({
    repository: createChildLibraryRepository(executor),
    youtubeMetadata: getYouTubeMetadataAdapter(),
  });
}

export async function listParentReviewQueueForRequest(
  householdId: string,
  limit = 50,
): Promise<readonly ReviewQueueItem[]> {
  return withDatabaseExecutor((executor) =>
    listPendingReviewQueue(executor, householdId, limit),
  );
}

export async function listParentLibraryForRequest(
  householdId: string,
  limit = 50,
): Promise<readonly ReviewQueueItem[]> {
  return withDatabaseExecutor((executor) =>
    listParentLibraryItems(executor, householdId, limit),
  );
}

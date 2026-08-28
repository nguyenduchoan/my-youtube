import "server-only";

import {
  getEligibleChildVideo,
  listEligibleChildVideos,
  updateVideoMetadataIfVersionMatches,
  type DatabaseExecutor,
} from "@/server/persistence/repository";

import type { ChildLibraryRepository } from "./service";

export function createChildLibraryRepository(
  executor: DatabaseExecutor,
): ChildLibraryRepository {
  return {
    listEligibleChildVideos: ({ householdId, childProfileId, limit }) =>
      listEligibleChildVideos(executor, householdId, childProfileId, limit),
    getEligibleChildVideo: ({ householdId, childProfileId, sourceVideoId }) =>
      getEligibleChildVideo(executor, householdId, childProfileId, sourceVideoId),
    updateVideoMetadataIfVersionMatches: (input) =>
      updateVideoMetadataIfVersionMatches(executor, input),
  };
}

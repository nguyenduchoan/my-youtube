// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  isReviewDecision,
  mapAppSessionRow,
  mapReviewQueueItemRow,
  mapVideoReviewRow,
  requirePageLimit,
  type AppSessionRow,
  type SourceRow,
  type SourceVideoRow,
  type VideoReviewRow,
  type VideoRow,
} from "@/server/persistence/types";

const createdAt = new Date("2026-08-28T12:00:00.000Z");
const reviewedAt = new Date("2026-08-28T12:01:00.000Z");

const videoRow: VideoRow = {
  video_id: "video-id",
  youtube_video_id: "dQw4w9WgXcQ",
  title: "Synthetic title",
  channel_id: "synthetic-channel-id",
  channel_title: "Synthetic channel",
  thumbnail_url: null,
  duration_seconds: null,
  published_at: null,
  embeddable: true,
  playability: "PLAYABLE",
  metadata_checked_at: null,
  metadata_fresh_until: null,
  video_version: 2,
  video_created_at: createdAt,
  video_updated_at: reviewedAt,
};

const sourceRow: SourceRow = {
  source_id: "source-id",
  source_household_id: "household-id",
  source_type: "DIRECT_VIDEO",
  source_identifier: "dQw4w9WgXcQ",
  submitted_by_parent_user_id: "parent-id",
  source_created_at: createdAt,
};

const sourceVideoRow: SourceVideoRow = {
  source_video_id: "source-video-id",
  source_video_household_id: "household-id",
  source_id: "source-id",
  linked_video_id: "video-id",
  source_video_created_at: createdAt,
};

const reviewRow: VideoReviewRow = {
  review_id: "review-id",
  review_household_id: "household-id",
  review_source_video_id: "source-video-id",
  review_status: "APPROVED",
  risk_flags: [],
  reviewed_by_parent_user_id: "parent-id",
  reviewed_at: reviewedAt,
  revoked_at: null,
  revoked_by_parent_user_id: null,
  revoke_reason: null,
  review_version: 2,
  review_created_at: createdAt,
  review_updated_at: reviewedAt,
};

describe("persistence row mappers", () => {
  it("maps review rows into household-scoped intake data", () => {
    expect(
      mapReviewQueueItemRow({
        ...sourceRow,
        ...videoRow,
        ...sourceVideoRow,
        ...reviewRow,
      }),
    ).toEqual({
      source: {
        id: "source-id",
        householdId: "household-id",
        sourceType: "DIRECT_VIDEO",
        sourceIdentifier: "dQw4w9WgXcQ",
        submittedByParentUserId: "parent-id",
        createdAt,
      },
      video: {
        id: "video-id",
        youtubeVideoId: "dQw4w9WgXcQ",
        title: "Synthetic title",
        channelId: "synthetic-channel-id",
        channelTitle: "Synthetic channel",
        thumbnailUrl: null,
        durationSeconds: null,
        publishedAt: null,
        embeddable: true,
        playability: "PLAYABLE",
        metadataCheckedAt: null,
        metadataFreshUntil: null,
        version: 2,
        createdAt,
        updatedAt: reviewedAt,
      },
      sourceVideo: {
        id: "source-video-id",
        householdId: "household-id",
        sourceId: "source-id",
        videoId: "video-id",
        createdAt,
      },
      review: {
        id: "review-id",
        householdId: "household-id",
        sourceVideoId: "source-video-id",
        reviewStatus: "APPROVED",
        riskFlags: [],
        reviewedByParentUserId: "parent-id",
        reviewedAt,
        revokedAt: null,
        revokedByParentUserId: null,
        revokeReason: null,
        version: 2,
        createdAt,
        updatedAt: reviewedAt,
      },
    });
  });

  it("preserves a parent principal when mapping a child-mode session", () => {
    const row: AppSessionRow = {
      id: "session-id",
      household_id: "household-id",
      parent_user_id: "parent-id",
      child_profile_id: "child-id",
      mode: "CHILD",
      version: 3,
      expires_at: reviewedAt,
      revoked_at: null,
      created_at: createdAt,
      updated_at: reviewedAt,
    };

    expect(mapAppSessionRow(row)).toMatchObject({
      parentUserId: "parent-id",
      childProfileId: "child-id",
      mode: "CHILD",
      version: 3,
    });
  });

  it("maps separate review revocation state", () => {
    expect(mapVideoReviewRow(reviewRow)).toMatchObject({
      reviewStatus: "APPROVED",
      revokedAt: null,
      revokedByParentUserId: null,
      revokeReason: null,
    });
  });
});

describe("persistence helpers", () => {
  it("recognizes only terminal review decisions", () => {
    expect(isReviewDecision("APPROVED")).toBe(true);
    expect(isReviewDecision("REJECTED")).toBe(true);
    expect(isReviewDecision("PENDING")).toBe(false);
  });

  it("uses a bounded default page size", () => {
    expect(requirePageLimit(undefined)).toBe(50);
    expect(requirePageLimit(1)).toBe(1);
    expect(requirePageLimit(100)).toBe(100);
  });

  it.each([0, 101, 1.5, Number.NaN])(
    "rejects invalid page size %s",
    (limit) => {
      expect(() => requirePageLimit(limit)).toThrow(
        "Page limit must be an integer between 1 and 100.",
      );
    },
  );
});

// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import {
  findActiveAppSessionByOpaqueId,
  findParentUserByAuthSubject,
  getEligibleChildVideo,
  lockIdempotencyRecord,
  listEligibleChildVideos,
  reserveIdempotencyRequest,
  updateAppSessionMode,
  updateVideoMetadataIfVersionMatches,
  updateVideoReviewConditionally,
  upsertPendingVideoIntake,
  type DatabaseExecutor,
} from "@/server/persistence/repository";

const createdAt = new Date("2026-08-28T12:00:00.000Z");
const expiresAt = new Date("2026-08-28T13:00:00.000Z");

const sessionRow = {
  id: "session-id",
  household_id: "household-id",
  parent_user_id: "parent-id",
  child_profile_id: null,
  mode: "PARENT" as const,
  version: 3,
  expires_at: expiresAt,
  revoked_at: null,
  created_at: createdAt,
  updated_at: createdAt,
};

function executorReturning(row: object): {
  executor: DatabaseExecutor;
  query: ReturnType<typeof vi.fn>;
} {
  const query = vi.fn().mockResolvedValue({ rows: [row] });

  return {
    executor: { query } as unknown as DatabaseExecutor,
    query,
  };
}

const eligibleVideoRow = {
  source_video_id: "source-video-id",
  video_id: "video-id",
  youtube_video_id: "FAKEvideo01",
  title: "Synthetic title",
  channel_id: "channel-id",
  channel_title: "Synthetic channel",
  thumbnail_url: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
  duration_seconds: 181,
  published_at: createdAt,
  video_version: 3,
  metadata_fresh_until: expiresAt,
};

const updatedVideoRow = {
  video_id: "video-id",
  youtube_video_id: "FAKEvideo01",
  title: "Refreshed title",
  channel_id: "channel-id",
  channel_title: "Synthetic channel",
  thumbnail_url: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
  duration_seconds: 181,
  published_at: createdAt,
  embeddable: true,
  playability: "PLAYABLE" as const,
  metadata_checked_at: createdAt,
  metadata_fresh_until: expiresAt,
  video_version: 4,
  video_created_at: createdAt,
  video_updated_at: expiresAt,
};

describe("authentication lookups", () => {
  it("derives the household from an active opaque session ID", async () => {
    const { executor, query } = executorReturning(sessionRow);

    await expect(
      findActiveAppSessionByOpaqueId(executor, "session-id"),
    ).resolves.toMatchObject({
      householdId: "household-id",
      parentUserId: "parent-id",
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE id = $1"),
      ["session-id"],
    );
  });

  it("looks up a parent principal without a client-supplied household", async () => {
    const { executor, query } = executorReturning({
      id: "parent-id",
      household_id: "household-id",
      auth_subject: "dev-parent",
      created_at: createdAt,
    });

    await expect(
      findParentUserByAuthSubject(executor, "dev-parent"),
    ).resolves.toMatchObject({ householdId: "household-id" });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE auth_subject = $1"),
      ["dev-parent"],
    );
  });

  it("preserves session expiry when switching mode", async () => {
    const { executor, query } = executorReturning({
      ...sessionRow,
      child_profile_id: "child-id",
      mode: "CHILD" as const,
      version: 4,
    });

    await expect(
      updateAppSessionMode(executor, {
        householdId: "household-id",
        sessionId: "session-id",
        expectedVersion: 3,
        mode: "CHILD",
        childProfileId: "child-id",
      }),
    ).resolves.toMatchObject({
      mode: "CHILD",
      expiresAt,
    });

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];

    expect(sql).not.toContain("expires_at =");
    expect(values).toEqual([
      "household-id",
      "session-id",
      3,
      "child-id",
      "CHILD",
    ]);
  });
});

describe("intake and review persistence", () => {
  it("refreshes existing playable metadata and persists risk flags without changing review state", async () => {
    const { executor, query } = executorReturning({});

    await upsertPendingVideoIntake(executor, {
      householdId: "household-id",
      submittedByParentUserId: "parent-id",
      youtubeVideoId: "FAKEvideo01",
      title: "Refreshed title",
      channelId: "channel-id",
      channelTitle: "Synthetic channel",
      thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
      durationSeconds: 180,
      publishedAt: createdAt,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: createdAt,
      metadataFreshUntil: expiresAt,
    }).catch(() => undefined);

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("THEN EXCLUDED.title");
    expect(sql).toContain("THEN EXCLUDED.playability");
    expect(sql).toContain(
      "EXCLUDED.metadata_checked_at > videos.metadata_checked_at",
    );
    expect(sql).toContain("WHEN video_reviews.review_status = 'PENDING'");
    expect(sql).toContain(
      "video_reviews.risk_flags IS DISTINCT FROM EXCLUDED.risk_flags",
    );
    expect(sql).toContain("THEN video_reviews.version + 1");
    expect(sql).toContain("v.duration_seconds <= 180");
    expect(sql).not.toContain("review_status = EXCLUDED.review_status");
    expect(values).toHaveLength(17);
  });

  it("uses a transaction-scoped idempotency lock before a durable mutation", async () => {
    const { executor, query } = executorReturning({});

    await lockIdempotencyRecord(executor, {
      householdId: "household-id",
      actorParentUserId: "parent-id",
      operation: "ADD_VIDEO",
      idempotencyKey: "key-123",
    });

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("hashtextextended");
    expect(values).toEqual([
      "household-id",
      "parent-id",
      "ADD_VIDEO",
      "key-123",
    ]);
  });

  it("conditionally approves only a playable, embeddable pending review", async () => {
    const { executor, query } = executorReturning({});

    await updateVideoReviewConditionally(executor, {
      householdId: "household-id",
      sourceVideoId: "source-video-id",
      expectedVersion: 4,
      action: "APPROVE",
      reviewerParentUserId: "parent-id",
    }).catch(() => undefined);

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("WHEN $6::text = 'APPROVE'");
    expect(sql).toContain("THEN $3::uuid");
    expect(sql).toContain("THEN $4::uuid");
    expect(sql).toContain("THEN $7::text");
    expect(sql).toContain("r.version = $5");
    expect(sql).toContain("v.playability = 'PLAYABLE'");
    expect(sql).toContain("v.embeddable = true");
    expect(sql).not.toContain("risk_flags =");
    expect(values).toEqual([
      "household-id",
      "source-video-id",
      "parent-id",
      null,
      4,
      "APPROVE",
      null,
    ]);
  });
});

describe("idempotency reservations", () => {
  it("creates a live lease before external work can begin", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "reservation-id",
            household_id: "household-id",
            actor_parent_user_id: "parent-id",
            operation: "ADD_VIDEO",
            idempotency_key: "key-123",
            request_fingerprint: "a".repeat(64),
            reservation_token: "00000000-0000-4000-8000-000000000001",
            lease_expires_at: expiresAt,
            created_at: createdAt,
            updated_at: createdAt,
          },
        ],
      });
    const executor = { query } as unknown as DatabaseExecutor;

    await expect(
      reserveIdempotencyRequest(executor, {
        householdId: "household-id",
        actorParentUserId: "parent-id",
        operation: "ADD_VIDEO",
        idempotencyKey: "key-123",
        requestFingerprint: "a".repeat(64),
        reservationToken: "00000000-0000-4000-8000-000000000001",
        now: createdAt,
        leaseExpiresAt: expiresAt,
      }),
    ).resolves.toEqual({
      decision: "acquired",
      reservationToken: "00000000-0000-4000-8000-000000000001",
    });

    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[3]?.[0]).toContain(
      "INSERT INTO idempotency_reservations",
    );
  });

  it("does not acquire a second live lease for the same request", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "reservation-id",
            household_id: "household-id",
            actor_parent_user_id: "parent-id",
            operation: "ADD_VIDEO",
            idempotency_key: "key-123",
            request_fingerprint: "a".repeat(64),
            reservation_token: "00000000-0000-4000-8000-000000000001",
            lease_expires_at: expiresAt,
            created_at: createdAt,
            updated_at: createdAt,
          },
        ],
      });
    const executor = { query } as unknown as DatabaseExecutor;

    await expect(
      reserveIdempotencyRequest(executor, {
        householdId: "household-id",
        actorParentUserId: "parent-id",
        operation: "ADD_VIDEO",
        idempotencyKey: "key-123",
        requestFingerprint: "a".repeat(64),
        now: createdAt,
        leaseExpiresAt: expiresAt,
      }),
    ).resolves.toEqual({ decision: "in_progress" });
    expect(query).toHaveBeenCalledTimes(3);
  });
});

describe("child eligibility persistence", () => {
  it("uses the canonical household-scoped predicate for finite lists", async () => {
    const { executor, query } = executorReturning(eligibleVideoRow);
    query.mockResolvedValueOnce({ rows: [eligibleVideoRow] });

    await expect(
      listEligibleChildVideos(executor, "household-id", "child-id", 1),
    ).resolves.toHaveLength(1);

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("c.household_id = $1");
    expect(sql).toContain("c.id = $2");
    expect(sql).toContain("s.source_type = 'DIRECT_VIDEO'");
    expect(sql).toContain("r.review_status = 'APPROVED'");
    expect(sql).toContain("r.revoked_at IS NULL");
    expect(sql).toContain("v.playability = 'PLAYABLE'");
    expect(sql).toContain("v.embeddable = true");
    expect(values).toEqual(["household-id", "child-id", 1]);
  });

  it("uses the same canonical predicate for a specific watch authorization", async () => {
    const { executor, query } = executorReturning(eligibleVideoRow);

    await expect(
      getEligibleChildVideo(
        executor,
        "household-id",
        "child-id",
        "source-video-id",
      ),
    ).resolves.toMatchObject({
      videoId: "video-id",
      version: 3,
      metadataFreshUntil: expiresAt,
    });

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("sv.id = $3");
    expect(sql).toContain("v.embeddable = true");
    expect(values).toEqual(["household-id", "child-id", "source-video-id"]);
  });

  it("updates metadata only when the video version matches", async () => {
    const { executor, query } = executorReturning(updatedVideoRow);

    await expect(
      updateVideoMetadataIfVersionMatches(executor, {
        videoId: "video-id",
        expectedVersion: 3,
        title: "Refreshed title",
        channelId: "channel-id",
        channelTitle: "Synthetic channel",
        thumbnailUrl: "https://i.ytimg.com/vi/FAKEvideo01/hqdefault.jpg",
        durationSeconds: 181,
        publishedAt: createdAt,
        embeddable: true,
        playability: "PLAYABLE",
        metadataCheckedAt: createdAt,
        metadataFreshUntil: expiresAt,
      }),
    ).resolves.toMatchObject({ id: "video-id", version: 4 });

    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("AND version = $2");
    expect(sql).toContain("metadata_checked_at < $11");
    expect(sql).toContain("version = version + 1");
    expect(values.slice(0, 2)).toEqual(["video-id", 3]);
  });
});

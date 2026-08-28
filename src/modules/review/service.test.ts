// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import { createIdempotencyFingerprint } from "@/modules/review/idempotency";
import { MAX_EXPECTED_REVIEW_VERSION } from "@/modules/review/types";
import type { DatabaseExecutor } from "@/server/persistence/repository";
import type {
  IdempotencyRecord,
  ReviewQueueItem,
} from "@/server/persistence/types";

import {
  createReviewService,
  type ReviewRepository,
  type ReviewTransactionRunner,
} from "./service";

const householdId = "00000000-0000-4000-8000-000000000001";
const parentUserId = "00000000-0000-4000-8000-000000000002";
const sourceVideoId = "00000000-0000-4000-8000-000000000003";
const requestId = "request_identifier_123";
const idempotencyKey = "idempotency_key_123";
const now = new Date("2026-08-28T12:00:00.000Z");

function reviewItem(
  overrides: Partial<ReviewQueueItem["review"]> = {},
  videoOverrides: Partial<ReviewQueueItem["video"]> = {},
): ReviewQueueItem {
  return {
    source: {
      id: "00000000-0000-4000-8000-000000000004",
      householdId,
      sourceType: "DIRECT_VIDEO",
      sourceIdentifier: "dQw4w9WgXcQ",
      submittedByParentUserId: parentUserId,
      createdAt: now,
    },
    video: {
      id: "00000000-0000-4000-8000-000000000005",
      youtubeVideoId: "dQw4w9WgXcQ",
      title: "A test video",
      channelId: "UC1234567890abcdefghijk",
      channelTitle: "A test channel",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      durationSeconds: 181,
      publishedAt: now,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: now,
      metadataFreshUntil: now,
      version: 0,
      createdAt: now,
      updatedAt: now,
      ...videoOverrides,
    },
    sourceVideo: {
      id: sourceVideoId,
      householdId,
      sourceId: "00000000-0000-4000-8000-000000000004",
      videoId: "00000000-0000-4000-8000-000000000005",
      createdAt: now,
    },
    review: {
      id: "00000000-0000-4000-8000-000000000006",
      householdId,
      sourceVideoId,
      reviewStatus: "PENDING",
      riskFlags: [],
      reviewedByParentUserId: null,
      reviewedAt: null,
      revokedAt: null,
      revokedByParentUserId: null,
      revokeReason: null,
      version: 4,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    },
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    householdId,
    parentUserId,
    sourceVideoId,
    action: "APPROVE",
    expectedVersion: 4,
    idempotencyKey,
    requestId,
    ...overrides,
  };
}

function createFixture(options?: {
  current?: ReviewQueueItem | null;
  updated?: ReviewQueueItem | null;
  stored?: IdempotencyRecord | null;
  transaction?: <T>(work: (executor: DatabaseExecutor) => Promise<T>) => Promise<T>;
}) {
  const executor = { query: vi.fn() } as unknown as DatabaseExecutor;
  const repository = {
    lockIdempotencyRecord: vi.fn().mockResolvedValue(undefined),
    findIdempotencyRecord: vi.fn().mockResolvedValue(options?.stored ?? null),
    getReviewQueueItem: vi.fn().mockResolvedValue(options?.current ?? reviewItem()),
    updateVideoReviewConditionally: vi.fn().mockResolvedValue(
      options && "updated" in options
        ? options.updated
        : reviewItem({ reviewStatus: "APPROVED", version: 5 }),
    ),
    insertIdempotencyRecord: vi.fn().mockResolvedValue({ id: "record" }),
    insertAuditEvent: vi.fn().mockResolvedValue({ id: "audit" }),
  } as unknown as ReviewRepository;
  const runInTransaction = vi.fn(async <T>(work: (executor: DatabaseExecutor) => Promise<T>) => {
    if (options?.transaction) {
      return options.transaction(work);
    }

    return work(executor);
  });

  return {
    executor,
    repository,
    runInTransaction,
    service: createReviewService({
      repository,
      runInTransaction: runInTransaction as unknown as ReviewTransactionRunner,
      now: () => now,
    }),
  };
}

describe("review service", () => {
  it("strictly validates action input before opening a transaction", async () => {
    const fixture = createFixture();

    await expect(
      fixture.service.execute(input({ expectedVersion: -1 })),
    ).resolves.toEqual({ status: 400, body: { code: "INVALID_REQUEST" } });
    await expect(
      fixture.service.execute({
        ...input(),
        expectedVersion: MAX_EXPECTED_REVIEW_VERSION + 1,
      }),
    ).resolves.toEqual({ status: 400, body: { code: "INVALID_REQUEST" } });

    expect(fixture.runInTransaction).not.toHaveBeenCalled();
    expect(fixture.repository.getReviewQueueItem).not.toHaveBeenCalled();
  });

  it.each([
    ["APPROVE", reviewItem({ reviewStatus: "APPROVED", version: 5 }), "VIDEO_APPROVED", "APPROVED"],
    ["REJECT", reviewItem({ reviewStatus: "REJECTED", version: 5 }), "VIDEO_REJECTED", "REJECTED"],
  ] as const)("%s persists a conditional transition, durable response, and audit", async (action, updated, auditAction, outcome) => {
    const fixture = createFixture({ updated });

    await expect(
      fixture.service.execute(input({ action })),
    ).resolves.toMatchObject({
      status: 200,
      body: { outcome, sourceVideoId, review: { version: 5 } },
    });

    expect(fixture.repository.updateVideoReviewConditionally).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({
        householdId,
        sourceVideoId,
        reviewerParentUserId: parentUserId,
        expectedVersion: 4,
        action,
      }),
    );
    expect(
      fixture.repository.updateVideoReviewConditionally,
    ).not.toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ riskFlags: expect.anything() }),
    );
    expect(fixture.repository.insertIdempotencyRecord).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ responseStatus: 200 }),
    );
    expect(fixture.repository.insertAuditEvent).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ action: auditAction, outcome: "SUCCESS", requestId }),
    );
  });

  it("revokes an approved review with a server timestamp and explicit reason", async () => {
    const approved = reviewItem({
      reviewStatus: "APPROVED",
      reviewedByParentUserId: parentUserId,
      reviewedAt: now,
    });
    const revoked = reviewItem({
      reviewStatus: "APPROVED",
      reviewedByParentUserId: parentUserId,
      reviewedAt: now,
      revokedAt: now,
      revokedByParentUserId: parentUserId,
      revokeReason: "No longer appropriate",
      version: 5,
    });
    const fixture = createFixture({ current: approved, updated: revoked });

    await expect(
      fixture.service.execute(
        input({ action: "REVOKE", reason: "No longer appropriate" }),
      ),
    ).resolves.toMatchObject({
      status: 200,
      body: { outcome: "REVOKED", review: { revokedAt: now.toISOString() } },
    });

    expect(fixture.repository.updateVideoReviewConditionally).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({
        action: "REVOKE",
        revokerParentUserId: parentUserId,
        revokeReason: "No longer appropriate",
      }),
    );
  });

  it("returns a durable conflict for stale or non-playable approval without mutation", async () => {
    const fixture = createFixture({
      current: reviewItem({}, { playability: "UNPLAYABLE" }),
    });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 409,
      body: {
        code: "REVIEW_CONFLICT",
        action: "APPROVE",
        currentStatus: "PENDING",
        currentVersion: 4,
      },
    });

    expect(fixture.repository.updateVideoReviewConditionally).not.toHaveBeenCalled();
    expect(fixture.repository.insertIdempotencyRecord).toHaveBeenCalledOnce();
    expect(fixture.repository.insertAuditEvent).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ action: "VIDEO_APPROVED", outcome: "CONFLICT" }),
    );
  });

  it("returns a durable conflict for a stale expected version", async () => {
    const fixture = createFixture();

    await expect(
      fixture.service.execute(input({ expectedVersion: 3 })),
    ).resolves.toEqual({
      status: 409,
      body: {
        code: "REVIEW_CONFLICT",
        action: "APPROVE",
        currentStatus: "PENDING",
        currentVersion: 4,
      },
    });

    expect(fixture.repository.updateVideoReviewConditionally).not.toHaveBeenCalled();
    expect(fixture.repository.insertAuditEvent).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ outcome: "CONFLICT" }),
    );
  });

  it("returns a conflict if a concurrent conditional update loses the version race", async () => {
    const latest = reviewItem({ reviewStatus: "REJECTED", version: 5 });
    const fixture = createFixture({ updated: null });
    const getReviewQueueItem = fixture.repository
      .getReviewQueueItem as unknown as ReturnType<typeof vi.fn>;
    getReviewQueueItem.mockResolvedValueOnce(reviewItem()).mockResolvedValueOnce(latest);

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 409,
      body: {
        code: "REVIEW_CONFLICT",
        action: "APPROVE",
        currentStatus: "REJECTED",
        currentVersion: 5,
      },
    });

    expect(fixture.repository.updateVideoReviewConditionally).toHaveBeenCalledOnce();
  });

  it("replays an exact durable response and does not load or mutate the aggregate", async () => {
    const fingerprint = createIdempotencyFingerprint("REVIEW_VIDEO", {
      sourceVideoId,
      action: "APPROVE",
      expectedVersion: 4,
    });
    const stored: IdempotencyRecord = {
      id: "00000000-0000-4000-8000-000000000007",
      householdId,
      actorParentUserId: parentUserId,
      operation: "REVIEW_VIDEO",
      idempotencyKey,
      requestFingerprint: fingerprint.requestHash,
      responseStatus: 200,
      responseBody: { outcome: "APPROVED", sourceVideoId },
      createdAt: now,
    };
    const fixture = createFixture({ stored });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 200,
      body: stored.responseBody,
    });

    expect(fixture.repository.getReviewQueueItem).not.toHaveBeenCalled();
    expect(fixture.repository.updateVideoReviewConditionally).not.toHaveBeenCalled();
  });

  it("refuses a reused idempotency key with another review payload", async () => {
    const fixture = createFixture({
      stored: {
        id: "00000000-0000-4000-8000-000000000007",
        householdId,
        actorParentUserId: parentUserId,
        operation: "REVIEW_VIDEO",
        idempotencyKey,
        requestFingerprint: "a".repeat(64),
        responseStatus: 200,
        responseBody: { outcome: "APPROVED", sourceVideoId },
        createdAt: now,
      },
    });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 409,
      body: { code: "IDEMPOTENCY_KEY_REUSED" },
    });

    expect(fixture.repository.getReviewQueueItem).not.toHaveBeenCalled();
    expect(fixture.repository.updateVideoReviewConditionally).not.toHaveBeenCalled();
  });

  it("propagates a transaction rollback failure", async () => {
    const rollbackError = new Error("transaction rolled back");
    const fixture = createFixture({
      transaction: async (work) => {
        await work({ query: vi.fn() } as unknown as DatabaseExecutor);
        throw rollbackError;
      },
    });

    await expect(fixture.service.execute(input())).rejects.toBe(rollbackError);
  });
});

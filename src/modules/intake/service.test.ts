// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import { createIdempotencyFingerprint } from "@/modules/review/idempotency";
import type { YouTubeMetadataPort } from "@/modules/youtube/types";
import type {
  DatabaseExecutor,
  IdempotencyReservationResult,
  VideoIntakeUpsertResult,
} from "@/server/persistence/repository";
import type { IdempotencyRecord } from "@/server/persistence/types";

import {
  createAddVideoService,
  type AddVideoRepository,
  type TransactionRunner,
} from "./service";

const householdId = "00000000-0000-4000-8000-000000000001";
const parentUserId = "00000000-0000-4000-8000-000000000002";
const sourceVideoId = "00000000-0000-4000-8000-000000000003";
const videoId = "dQw4w9WgXcQ";
const requestId = "request_identifier_123";
const idempotencyKey = "idempotency_key_123";
const now = new Date("2026-08-28T12:00:00.000Z");

function pendingItem(
  overrides: Partial<VideoIntakeUpsertResult> = {},
): VideoIntakeUpsertResult {
  return {
    source: {
      id: "00000000-0000-4000-8000-000000000004",
      householdId,
      sourceType: "DIRECT_VIDEO",
      sourceIdentifier: videoId,
      submittedByParentUserId: parentUserId,
      createdAt: now,
    },
    video: {
      id: "00000000-0000-4000-8000-000000000005",
      youtubeVideoId: videoId,
      title: "A test video",
      channelId: "UC1234567890abcdefghijk",
      channelTitle: "A test channel",
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSeconds: 181,
      publishedAt: now,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: now,
      metadataFreshUntil: new Date(now.getTime() + 900_000),
      version: 0,
      createdAt: now,
      updatedAt: now,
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
      version: 0,
      createdAt: now,
      updatedAt: now,
    },
    intakeCreated: true,
    ...overrides,
  };
}

function playableOutcome() {
  return {
    kind: "playable" as const,
    metadata: {
      videoId,
      title: "A test video",
      channelId: "UC1234567890abcdefghijk",
      channelTitle: "A test channel",
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt: now.toISOString(),
      durationSeconds: 180,
      riskFlags: ["SHORT_FORM_RISK"] as const,
      embeddable: true as const,
    },
  };
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    householdId,
    parentUserId,
    rawVideoInput: videoId,
    idempotencyKey,
    requestId,
    ...overrides,
  };
}

function idempotencyRecord(
  requestFingerprint: string,
  responseStatus = 201,
  responseBody: IdempotencyRecord["responseBody"] = {
    outcome: "PENDING",
    sourceVideoId,
  },
): IdempotencyRecord {
  return {
    id: "00000000-0000-4000-8000-000000000007",
    householdId,
    actorParentUserId: parentUserId,
    operation: "ADD_VIDEO",
    idempotencyKey,
    requestFingerprint,
    responseStatus,
    responseBody,
    createdAt: now,
  };
}

function createFixture(options?: {
  stored?: IdempotencyRecord | null;
  reservation?: IdempotencyReservationResult;
  outcome?: Awaited<ReturnType<YouTubeMetadataPort["getMetadata"]>>;
  item?: VideoIntakeUpsertResult;
  transaction?: <T>(work: (executor: DatabaseExecutor) => Promise<T>) => Promise<T>;
}) {
  const executor = { query: vi.fn() } as unknown as DatabaseExecutor;
  const events: string[] = [];
  let inTransaction = false;
  const expectedFingerprint = createIdempotencyFingerprint("ADD_VIDEO", {
    videoId,
  }).requestHash;
  const reservation = options?.reservation ?? (options?.stored
    ? options.stored.requestFingerprint === expectedFingerprint
      ? { decision: "completed" as const, record: options.stored }
      : { decision: "conflict" as const }
    : { decision: "acquired" as const, reservationToken: "reservation-token" });
  const repository = {
    reserveIdempotencyRequest: vi.fn().mockResolvedValue(reservation),
    releaseIdempotencyReservation: vi.fn().mockResolvedValue(true),
    upsertPendingVideoIntake: vi
      .fn()
      .mockResolvedValue(options?.item ?? pendingItem()),
    completeIdempotencyReservation: vi.fn().mockResolvedValue({ id: "record" }),
    insertAuditEvent: vi.fn().mockResolvedValue({ id: "audit" }),
  } as unknown as AddVideoRepository;
  const adapter = {
    getMetadata: vi.fn(async () => {
      expect(inTransaction).toBe(false);
      events.push("adapter");
      return options?.outcome ?? playableOutcome();
    }),
  } satisfies YouTubeMetadataPort;
  const runInTransaction = vi.fn(async <T>(work: (executor: DatabaseExecutor) => Promise<T>) => {
    events.push("transaction");
    inTransaction = true;

    try {
      if (options?.transaction) {
        return await options.transaction(work);
      }

      return await work(executor);
    } finally {
      inTransaction = false;
    }
  });

  return {
    adapter,
    events,
    executor,
    repository,
    runInTransaction,
    service: createAddVideoService({
      repository,
      runInTransaction: runInTransaction as unknown as TransactionRunner,
      youtubeMetadata: adapter,
      now: () => now,
    }),
  };
}

describe("add video service", () => {
  it("strictly rejects invalid input before any database or adapter call", async () => {
    const fixture = createFixture();

    await expect(
      fixture.service.execute(input({ rawVideoInput: "https://example.test/video" })),
    ).resolves.toEqual({ status: 400, body: { code: "INVALID_REQUEST" } });

    expect(fixture.adapter.getMetadata).not.toHaveBeenCalled();
    expect(fixture.repository.reserveIdempotencyRequest).not.toHaveBeenCalled();
    expect(fixture.runInTransaction).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "unplayable" as const, reason: "PRIVATE" as const }, 422, "VIDEO_UNAVAILABLE"],
    [{ kind: "unknown" as const, reason: "TIMEOUT" as const }, 503, "METADATA_UNAVAILABLE"],
  ])("does not write unplayable or unknown metadata", async (outcome, status, code) => {
    const fixture = createFixture({ outcome });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status,
      body: { code },
    });

    expect(fixture.adapter.getMetadata).toHaveBeenCalledWith(videoId);
    expect(fixture.repository.upsertPendingVideoIntake).not.toHaveBeenCalled();
    expect(fixture.repository.completeIdempotencyReservation).not.toHaveBeenCalled();
    expect(fixture.repository.insertAuditEvent).not.toHaveBeenCalled();
    expect(fixture.repository.releaseIdempotencyReservation).toHaveBeenCalledOnce();
    expect(fixture.runInTransaction).toHaveBeenCalledTimes(2);
  });

  it("persists playable metadata, risk flags, idempotency, and audit atomically", async () => {
    const fixture = createFixture();

    await expect(fixture.service.execute(input())).resolves.toMatchObject({
      status: 201,
      body: {
        outcome: "PENDING",
        created: true,
        sourceVideoId,
        review: { status: "PENDING" },
        video: { playability: "PLAYABLE", embeddable: true },
      },
    });

    expect(fixture.events).toEqual(["transaction", "adapter", "transaction"]);
    expect(fixture.repository.upsertPendingVideoIntake).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({
        householdId,
        submittedByParentUserId: parentUserId,
        youtubeVideoId: videoId,
        playability: "PLAYABLE",
        embeddable: true,
        metadataCheckedAt: now,
        metadataFreshUntil: new Date(now.getTime() + 900_000),
      }),
    );
    expect(fixture.repository.completeIdempotencyReservation).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({
        reservationToken: "reservation-token",
        responseStatus: 201,
      }),
    );
    expect(fixture.repository.insertAuditEvent).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({
        action: "VIDEO_INTAKE_CREATED",
        resourceId: sourceVideoId,
        requestId,
        outcome: "SUCCESS",
      }),
    );
  });

  it("reports the persisted state when the video already exists", async () => {
    const current = pendingItem();
    const fixture = createFixture({
      item: pendingItem({
        intakeCreated: false,
        review: {
          ...current.review,
          reviewStatus: "APPROVED",
          reviewedByParentUserId: parentUserId,
          reviewedAt: now,
          revokedAt: now,
          revokedByParentUserId: parentUserId,
          revokeReason: "No longer suitable",
          version: 2,
        },
      }),
    });

    await expect(fixture.service.execute(input())).resolves.toMatchObject({
      status: 200,
      body: {
        outcome: "REVOKED",
        created: false,
        sourceVideoId,
        review: { status: "APPROVED", version: 2 },
      },
    });
    expect(fixture.repository.completeIdempotencyReservation).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ responseStatus: 200 }),
    );
    expect(fixture.repository.insertAuditEvent).toHaveBeenCalledWith(
      fixture.executor,
      expect.objectContaining({ action: "VIDEO_INTAKE_REUSED" }),
    );
  });

  it("replays a durable identical request without calling the adapter", async () => {
    const fingerprint = createIdempotencyFingerprint("ADD_VIDEO", { videoId });
    const stored = idempotencyRecord(fingerprint.requestHash, 201, {
      outcome: "PENDING",
      sourceVideoId,
    });
    const fixture = createFixture({ stored });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 200,
      body: { ...stored.responseBody, replayed: true },
    });

    expect(fixture.adapter.getMetadata).not.toHaveBeenCalled();
    expect(fixture.runInTransaction).toHaveBeenCalledOnce();
    expect(fixture.repository.upsertPendingVideoIntake).not.toHaveBeenCalled();
  });

  it("refuses an idempotency key reused with another payload before adapter work", async () => {
    const fixture = createFixture({ stored: idempotencyRecord("0".repeat(64)) });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 409,
      body: { code: "IDEMPOTENCY_KEY_REUSED" },
    });

    expect(fixture.adapter.getMetadata).not.toHaveBeenCalled();
    expect(fixture.runInTransaction).toHaveBeenCalledOnce();
  });

  it("does not call the adapter while the same idempotency key has a live lease", async () => {
    const fixture = createFixture({
      reservation: { decision: "in_progress" },
    });

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 409,
      body: { code: "REQUEST_IN_PROGRESS" },
    });
    expect(fixture.adapter.getMetadata).not.toHaveBeenCalled();
    expect(fixture.runInTransaction).toHaveBeenCalledOnce();
  });

  it("does not leave a partial write when metadata retrieval throws", async () => {
    const fixture = createFixture();
    fixture.adapter.getMetadata.mockRejectedValueOnce(new Error("network failure"));

    await expect(fixture.service.execute(input())).resolves.toEqual({
      status: 503,
      body: { code: "METADATA_UNAVAILABLE" },
    });

    expect(fixture.repository.upsertPendingVideoIntake).not.toHaveBeenCalled();
    expect(fixture.repository.completeIdempotencyReservation).not.toHaveBeenCalled();
    expect(fixture.repository.insertAuditEvent).not.toHaveBeenCalled();
    expect(fixture.repository.releaseIdempotencyReservation).toHaveBeenCalledOnce();
    expect(fixture.runInTransaction).toHaveBeenCalledTimes(2);
  });

  it("propagates transaction rollback failures instead of returning a false success", async () => {
    const rollbackError = new Error("transaction rolled back");
    let transactionCount = 0;
    const fixture = createFixture({
      transaction: async (work) => {
        transactionCount += 1;
        const result = await work({ query: vi.fn() } as unknown as DatabaseExecutor);

        if (transactionCount === 2) {
          throw rollbackError;
        }

        return result;
      },
    });

    await expect(fixture.service.execute(input())).rejects.toBe(rollbackError);
  });
});

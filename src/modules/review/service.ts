import "server-only";

import { z } from "zod";

import {
  createIdempotencyFingerprint,
  resolveIdempotency,
} from "@/modules/review/idempotency";
import { planReviewTransition } from "@/modules/review/state-machine";
import {
  MAX_EXPECTED_REVIEW_VERSION,
  type ReviewTransitionAction,
} from "@/modules/review/types";
import type {
  DatabaseExecutor,
  findIdempotencyRecord,
  getReviewQueueItem,
  insertAuditEvent,
  insertIdempotencyRecord,
  lockIdempotencyRecord,
  updateVideoReviewConditionally,
} from "@/server/persistence/repository";
import type {
  IdempotencyOperation,
  IdempotencyRecord,
  JsonObject,
  ReviewQueueItem,
} from "@/server/persistence/types";

const idempotencyKeyPattern = /^[A-Za-z0-9_-]{1,128}$/;
const requestIdPattern = /^[A-Za-z0-9_-]{16,128}$/;

const reviewInputSchema = z
  .object({
    householdId: z.string().uuid(),
    parentUserId: z.string().uuid(),
    sourceVideoId: z.string().uuid(),
    action: z.enum(["APPROVE", "REJECT", "REVOKE"]),
    expectedVersion: z
      .number()
      .int()
      .min(0)
      .max(MAX_EXPECTED_REVIEW_VERSION),
    reason: z.string().trim().min(1).max(200).optional(),
    idempotencyKey: z.string().regex(idempotencyKeyPattern),
    requestId: z.string().regex(requestIdPattern),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.action === "REVOKE" && !value.reason) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A revoke reason is required.",
      });
    }

    if (value.action !== "REVOKE" && value.reason !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A reason is only valid for revocation.",
      });
    }
  });

export interface ReviewTransactionRunner {
  <T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
}

export interface ReviewRepository {
  findIdempotencyRecord: typeof findIdempotencyRecord;
  getReviewQueueItem: typeof getReviewQueueItem;
  insertAuditEvent: typeof insertAuditEvent;
  insertIdempotencyRecord: typeof insertIdempotencyRecord;
  lockIdempotencyRecord: typeof lockIdempotencyRecord;
  updateVideoReviewConditionally: typeof updateVideoReviewConditionally;
}

export interface ReviewServiceDependencies {
  readonly repository: ReviewRepository;
  readonly runInTransaction: ReviewTransactionRunner;
  readonly now?: () => Date;
}

export interface ReviewServiceResponse {
  readonly status: number;
  readonly body: JsonObject;
}

type ReviewAction = "APPROVE" | "REJECT" | "REVOKE";

interface ValidatedReviewInput {
  readonly householdId: string;
  readonly parentUserId: string;
  readonly sourceVideoId: string;
  readonly action: ReviewAction;
  readonly expectedVersion: number;
  readonly reason?: string;
  readonly idempotencyKey: string;
  readonly requestId: string;
}

function invalidRequestResponse(): ReviewServiceResponse {
  return { status: 400, body: { code: "INVALID_REQUEST" } };
}

function idempotencyConflictResponse(): ReviewServiceResponse {
  return { status: 409, body: { code: "IDEMPOTENCY_KEY_REUSED" } };
}

function reviewNotFoundResponse(): ReviewServiceResponse {
  return { status: 404, body: { code: "REVIEW_NOT_FOUND" } };
}

function actionOperation(action: ReviewAction): IdempotencyOperation {
  return action === "REVOKE" ? "REVOKE_VIDEO" : "REVIEW_VIDEO";
}

function auditAction(action: ReviewAction): string {
  switch (action) {
    case "APPROVE":
      return "VIDEO_APPROVED";
    case "REJECT":
      return "VIDEO_REJECTED";
    case "REVOKE":
      return "VIDEO_REVOKED";
  }
}

function responseOutcome(action: ReviewAction): string {
  switch (action) {
    case "APPROVE":
      return "APPROVED";
    case "REJECT":
      return "REJECTED";
    case "REVOKE":
      return "REVOKED";
  }
}

function formatDate(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function reviewSuccessResponse(
  action: ReviewAction,
  item: ReviewQueueItem,
): ReviewServiceResponse {
  return {
    status: 200,
    body: {
      outcome: responseOutcome(action),
      sourceVideoId: item.sourceVideo.id,
      review: {
        status: item.review.reviewStatus,
        version: item.review.version,
        riskFlags: [...item.review.riskFlags],
        reviewedAt: formatDate(item.review.reviewedAt),
        revokedAt: formatDate(item.review.revokedAt),
      },
    },
  };
}

function reviewConflictResponse(
  action: ReviewTransitionAction,
  item?: ReviewQueueItem,
): ReviewServiceResponse {
  return {
    status: 409,
    body: {
      code: "REVIEW_CONFLICT",
      action,
      ...(item
        ? {
            currentStatus: item.review.reviewStatus,
            currentVersion: item.review.version,
          }
        : {}),
    },
  };
}

function toReviewRecord(item: ReviewQueueItem) {
  return {
    approvalStatus: item.review.reviewStatus,
    playability: item.video.playability,
    embeddable: item.video.embeddable,
    revokedAt: formatDate(item.review.revokedAt),
    version: item.review.version,
    riskFlags: item.review.riskFlags.filter(
      (flag): flag is "SHORT_FORM_RISK" => flag === "SHORT_FORM_RISK",
    ),
  } as const;
}

function resolveStoredResponse(
  stored: IdempotencyRecord | null,
  operation: IdempotencyOperation,
  requestFingerprint: string,
): ReviewServiceResponse | null {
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
      status: stored.responseStatus,
      body: stored.responseBody,
    };
  }

  return resolution.decision === "conflict"
    ? idempotencyConflictResponse()
    : null;
}

async function persistResponse(
  executor: DatabaseExecutor,
  repository: ReviewRepository,
  input: ValidatedReviewInput,
  operation: IdempotencyOperation,
  requestFingerprint: string,
  response: ReviewServiceResponse,
  outcome: "SUCCESS" | "CONFLICT" | "DENIED",
): Promise<ReviewServiceResponse> {
  const idempotencyRecord = await repository.insertIdempotencyRecord(executor, {
    householdId: input.householdId,
    actorParentUserId: input.parentUserId,
    operation,
    idempotencyKey: input.idempotencyKey,
    requestFingerprint,
    responseStatus: response.status,
    responseBody: response.body,
  });

  if (!idempotencyRecord) {
    throw new Error("Idempotency record insertion returned no row.");
  }

  await repository.insertAuditEvent(executor, {
    householdId: input.householdId,
    actorParentUserId: input.parentUserId,
    action: auditAction(input.action),
    resourceType: "SOURCE_VIDEO",
    resourceId: input.sourceVideoId,
    requestId: input.requestId,
    outcome,
  });

  return response;
}

export function createReviewService(dependencies: ReviewServiceDependencies): {
  execute(input: unknown): Promise<ReviewServiceResponse>;
} {
  const now = dependencies.now ?? (() => new Date());

  return {
    async execute(input: unknown): Promise<ReviewServiceResponse> {
      const parsedInput = reviewInputSchema.safeParse(input);

      if (!parsedInput.success) {
        return invalidRequestResponse();
      }

      const request: ValidatedReviewInput = parsedInput.data;
      const operation = actionOperation(request.action);
      const fingerprint = createIdempotencyFingerprint(operation, {
        sourceVideoId: request.sourceVideoId,
        action: request.action,
        expectedVersion: request.expectedVersion,
        ...(request.reason ? { reason: request.reason } : {}),
      });
      const idempotencyLookup = {
        householdId: request.householdId,
        actorParentUserId: request.parentUserId,
        operation,
        idempotencyKey: request.idempotencyKey,
      };

      return dependencies.runInTransaction(async (executor) => {
        await dependencies.repository.lockIdempotencyRecord(
          executor,
          idempotencyLookup,
        );

        const durableResponse = resolveStoredResponse(
          await dependencies.repository.findIdempotencyRecord(
            executor,
            idempotencyLookup,
          ),
          operation,
          fingerprint.requestHash,
        );

        if (durableResponse) {
          return durableResponse;
        }

        const current = await dependencies.repository.getReviewQueueItem(
          executor,
          request.householdId,
          request.sourceVideoId,
        );

        if (!current) {
          return persistResponse(
            executor,
            dependencies.repository,
            request,
            operation,
            fingerprint.requestHash,
            reviewNotFoundResponse(),
            "DENIED",
          );
        }

        const occurredAt = now();

        if (!Number.isFinite(occurredAt.getTime())) {
          throw new Error("Service clock returned an invalid time.");
        }

        const planned = planReviewTransition(toReviewRecord(current), {
          action: request.action,
          expectedVersion: request.expectedVersion,
          ...(request.action === "REVOKE"
            ? { occurredAt: occurredAt.toISOString() }
            : {}),
        });

        if (planned.kind === "conflict") {
          return persistResponse(
            executor,
            dependencies.repository,
            request,
            operation,
            fingerprint.requestHash,
            reviewConflictResponse(planned.action, current),
            "CONFLICT",
          );
        }

        const updated = await dependencies.repository.updateVideoReviewConditionally(
          executor,
          {
            householdId: request.householdId,
            sourceVideoId: request.sourceVideoId,
            expectedVersion: request.expectedVersion,
            action: request.action,
            ...(request.action === "REVOKE"
              ? {
                  revokerParentUserId: request.parentUserId,
                  revokeReason: request.reason,
                }
              : { reviewerParentUserId: request.parentUserId }),
          },
        );

        if (!updated) {
          const latest = await dependencies.repository.getReviewQueueItem(
            executor,
            request.householdId,
            request.sourceVideoId,
          );

          return persistResponse(
            executor,
            dependencies.repository,
            request,
            operation,
            fingerprint.requestHash,
            reviewConflictResponse(request.action, latest ?? undefined),
            "CONFLICT",
          );
        }

        return persistResponse(
          executor,
          dependencies.repository,
          request,
          operation,
          fingerprint.requestHash,
          reviewSuccessResponse(request.action, updated),
          "SUCCESS",
        );
      });
    },
  };
}

import {
  MAX_EXPECTED_REVIEW_VERSION,
  type ReviewRecord,
  type ReviewTransitionAction,
  type ReviewTransitionRequest,
} from "./types";
import type {
  ReviewTransitionConflict,
  ReviewTransitionResult,
} from "./errors";

type UpdatedReviewRecord<TRecord extends ReviewRecord> = Omit<
  TRecord,
  "approvalStatus" | "revokedAt" | "version"
> &
  ReviewRecord;

function conflict(
  record: ReviewRecord,
  action: ReviewTransitionAction,
  code: ReviewTransitionConflict["code"],
): ReviewTransitionConflict {
  return {
    kind: "conflict",
    code,
    action,
    currentStatus: record.approvalStatus,
    currentVersion: record.version,
  };
}

function hasValidVersion(version: number): boolean {
  return (
    Number.isSafeInteger(version) &&
    version >= 0 &&
    version <= MAX_EXPECTED_REVIEW_VERSION
  );
}

function hasValidTimestamp(timestamp: string | undefined): timestamp is string {
  return (
    typeof timestamp === "string" &&
    timestamp.length > 0 &&
    Number.isFinite(Date.parse(timestamp))
  );
}

function incrementVersion(version: number): number | null {
  return version <= MAX_EXPECTED_REVIEW_VERSION ? version + 1 : null;
}

function transition<TRecord extends ReviewRecord>(
  record: TRecord,
  updates: Pick<ReviewRecord, "approvalStatus" | "revokedAt" | "version">,
): ReviewTransitionResult<UpdatedReviewRecord<TRecord>> {
  return {
    kind: "transition",
    record: { ...record, ...updates } as UpdatedReviewRecord<TRecord>,
  };
}

export function planReviewTransition<TRecord extends ReviewRecord>(
  record: TRecord,
  request: ReviewTransitionRequest,
): ReviewTransitionResult<UpdatedReviewRecord<TRecord>> {
  if (
    !hasValidVersion(record.version) ||
    !hasValidVersion(request.expectedVersion) ||
    request.expectedVersion !== record.version
  ) {
    return conflict(record, request.action, "VERSION_MISMATCH");
  }

  const nextVersion = incrementVersion(record.version);

  if (nextVersion === null) {
    return conflict(record, request.action, "VERSION_MISMATCH");
  }

  switch (request.action) {
    case "APPROVE":
      if (record.approvalStatus !== "PENDING") {
        return conflict(record, request.action, "INVALID_TRANSITION");
      }

      if (
        record.playability !== "PLAYABLE" ||
        !record.embeddable ||
        record.revokedAt !== null
      ) {
        return conflict(record, request.action, "INVALID_TRANSITION");
      }

      return transition(record, {
        approvalStatus: "APPROVED",
        revokedAt: null,
        version: nextVersion,
      });
    case "REJECT":
      if (record.approvalStatus !== "PENDING") {
        return conflict(record, request.action, "INVALID_TRANSITION");
      }

      return transition(record, {
        approvalStatus: "REJECTED",
        revokedAt: null,
        version: nextVersion,
      });
    case "REVOKE":
      if (
        record.approvalStatus !== "APPROVED" ||
        record.revokedAt !== null ||
        !hasValidTimestamp(request.occurredAt)
      ) {
        return conflict(record, request.action, "INVALID_TRANSITION");
      }

      return transition(record, {
        approvalStatus: "APPROVED",
        revokedAt: request.occurredAt,
        version: nextVersion,
      });
    case "RESTORE":
    case "UNREVOKE":
      return conflict(record, request.action, "INVALID_ACTION");
  }
}

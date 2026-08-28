import type { ApprovalStatus, ReviewTransitionAction } from "./types";

export type ReviewConflictCode =
  | "VERSION_MISMATCH"
  | "INVALID_TRANSITION"
  | "INVALID_ACTION";

export interface ReviewTransitionConflict {
  readonly kind: "conflict";
  readonly code: ReviewConflictCode;
  readonly action: ReviewTransitionAction;
  readonly currentStatus: ApprovalStatus;
  readonly currentVersion: number;
}

export interface ReviewTransitionSuccess<TRecord> {
  readonly kind: "transition";
  readonly record: TRecord;
}

export type ReviewTransitionResult<TRecord> =
  | ReviewTransitionSuccess<TRecord>
  | ReviewTransitionConflict;

export type IdempotencyDecision = "new" | "replay" | "conflict";

export interface IdempotencyResolution {
  readonly decision: IdempotencyDecision;
}

export class CanonicalJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalJsonError";
  }
}

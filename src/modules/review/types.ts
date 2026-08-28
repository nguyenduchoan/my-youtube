export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export type Playability = "UNKNOWN" | "PLAYABLE" | "UNPLAYABLE";

export type RiskFlag = "SHORT_FORM_RISK";

export const MAX_REVIEW_VERSION = 2_147_483_647;
export const MAX_EXPECTED_REVIEW_VERSION = MAX_REVIEW_VERSION - 1;

export interface ReviewRecord {
  readonly approvalStatus: ApprovalStatus;
  readonly playability: Playability;
  readonly embeddable: boolean;
  readonly revokedAt: string | null;
  readonly version: number;
  readonly riskFlags: readonly RiskFlag[];
}

export type ReviewTransitionAction =
  | "APPROVE"
  | "REJECT"
  | "REVOKE"
  | "RESTORE"
  | "UNREVOKE";

export interface ReviewTransitionRequest {
  readonly action: ReviewTransitionAction;
  readonly expectedVersion: number;
  readonly occurredAt?: string;
}

export interface ChildEligibilitySubject {
  readonly householdId: string;
}

export interface ChildEligibleRecord {
  readonly householdId: string;
  readonly approvalStatus: ApprovalStatus;
  readonly playability: Playability;
  readonly embeddable: boolean;
  readonly revokedAt: string | null;
}

export interface FreshnessInput {
  readonly checkedAt?: string | Date | null;
  readonly ttlMs: number;
  readonly now: number | Date;
}

export type JsonPrimitive = null | boolean | number | string;

export type JsonValue = JsonPrimitive | JsonArray | JsonObject;

export type JsonArray = readonly JsonValue[];

export interface JsonObject {
  readonly [key: string]: JsonValue;
}

export interface IdempotencyFingerprint {
  readonly operation: string;
  readonly requestHash: string;
}

export interface StoredIdempotencyRecord {
  readonly operation: string;
  readonly requestHash: string;
}

import type {
  ChildEligibilitySubject,
  ChildEligibleRecord,
  FreshnessInput,
} from "./types";

export type ChildEligibilityDecision = "eligible" | "denied";

export function evaluateChildEligibility(
  child: ChildEligibilitySubject,
  record: ChildEligibleRecord,
): ChildEligibilityDecision {
  if (
    child.householdId === record.householdId &&
    record.approvalStatus === "APPROVED" &&
    record.revokedAt === null &&
    record.playability === "PLAYABLE" &&
    record.embeddable
  ) {
    return "eligible";
  }

  return "denied";
}

export function filterEligibleRecords<TRecord extends ChildEligibleRecord>(
  child: ChildEligibilitySubject,
  records: readonly TRecord[],
): TRecord[] {
  return records.filter(
    (record) => evaluateChildEligibility(child, record) === "eligible",
  );
}

function toMilliseconds(value: number | Date): number | null {
  const milliseconds = value instanceof Date ? value.getTime() : value;

  return Number.isFinite(milliseconds) ? milliseconds : null;
}

export function isFresh({ checkedAt, ttlMs, now }: FreshnessInput): boolean {
  if (
    (typeof checkedAt !== "string" && !(checkedAt instanceof Date)) ||
    !Number.isFinite(ttlMs) ||
    ttlMs < 0
  ) {
    return false;
  }

  const checkedAtMilliseconds = toMilliseconds(
    checkedAt instanceof Date ? checkedAt : new Date(checkedAt),
  );
  const nowMilliseconds = toMilliseconds(now);

  if (checkedAtMilliseconds === null || nowMilliseconds === null) {
    return false;
  }

  const ageMs = nowMilliseconds - checkedAtMilliseconds;

  return ageMs >= 0 && ageMs <= ttlMs;
}

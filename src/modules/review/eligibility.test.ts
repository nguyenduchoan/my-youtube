import { describe, expect, it } from "vitest";

import {
  evaluateChildEligibility,
  filterEligibleRecords,
  isFresh,
} from "./eligibility";
import type { ChildEligibleRecord } from "./types";

const child = { householdId: "household-a" } as const;

type TestRecord = ChildEligibleRecord & { readonly id: string };

function record(overrides: Partial<TestRecord> = {}): TestRecord {
  return {
    id: "candidate-1",
    householdId: "household-a",
    approvalStatus: "APPROVED",
    playability: "PLAYABLE",
    embeddable: true,
    revokedAt: null,
    ...overrides,
  };
}

describe("evaluateChildEligibility", () => {
  it("allows only an approved, playable, embeddable, non-revoked record in the same household", () => {
    expect(evaluateChildEligibility(child, record())).toBe("eligible");
  });

  it.each([
    record({ householdId: "household-b" }),
    record({ approvalStatus: "PENDING" }),
    record({ approvalStatus: "REJECTED" }),
    record({ revokedAt: "2026-08-28T10:00:00.000Z" }),
    record({ playability: "UNKNOWN" }),
    record({ playability: "UNPLAYABLE" }),
    record({ embeddable: false }),
  ])("fails closed without exposing the denial reason", (candidate) => {
    expect(evaluateChildEligibility(child, candidate)).toBe("denied");
  });

  it("filters a finite record list using the same exact predicate", () => {
    const eligible = record({ id: "eligible" });
    const records = [
      eligible,
      record({ id: "cross-household", householdId: "household-b" }),
      record({ id: "pending", approvalStatus: "PENDING" }),
      record({ id: "revoked", revokedAt: "2026-08-28T10:00:00.000Z" }),
      record({ id: "unplayable", playability: "UNPLAYABLE" }),
    ];

    expect(filterEligibleRecords(child, records)).toEqual([eligible]);
    expect(records).toHaveLength(5);
  });
});

describe("isFresh", () => {
  const checkedAt = "2026-08-28T10:00:00.000Z";
  const checkedAtMs = Date.parse(checkedAt);

  it("treats the exact checkedAt plus TTL boundary as fresh", () => {
    expect(
      isFresh({ checkedAt, ttlMs: 1_000, now: checkedAtMs + 1_000 }),
    ).toBe(true);
    expect(
      isFresh({ checkedAt, ttlMs: 1_000, now: checkedAtMs + 1_001 }),
    ).toBe(false);
  });

  it("fails stale for missing, invalid, or future timestamps", () => {
    expect(isFresh({ ttlMs: 1_000, now: checkedAtMs })).toBe(false);
    expect(
      isFresh({ checkedAt: "not-a-timestamp", ttlMs: 1_000, now: checkedAtMs }),
    ).toBe(false);
    expect(
      isFresh({
        checkedAt: "2026-08-28T10:00:01.000Z",
        ttlMs: 1_000,
        now: checkedAtMs,
      }),
    ).toBe(false);
  });

  it("fails stale for an invalid TTL or explicit current time", () => {
    expect(isFresh({ checkedAt, ttlMs: -1, now: checkedAtMs })).toBe(false);
    expect(isFresh({ checkedAt, ttlMs: 1_000, now: Number.NaN })).toBe(false);
  });
});

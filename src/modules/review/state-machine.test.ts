import { describe, expect, it } from "vitest";

import { planReviewTransition } from "./state-machine";
import {
  MAX_EXPECTED_REVIEW_VERSION,
  type ReviewRecord,
} from "./types";

function record(overrides: Partial<ReviewRecord> = {}): ReviewRecord {
  return {
    approvalStatus: "PENDING",
    playability: "PLAYABLE",
    embeddable: true,
    revokedAt: null,
    version: 4,
    riskFlags: ["SHORT_FORM_RISK"],
    ...overrides,
  };
}

describe("planReviewTransition", () => {
  it("approves a playable, embeddable, non-revoked pending record", () => {
    const current = record();

    const result = planReviewTransition(current, {
      action: "APPROVE",
      expectedVersion: 4,
    });

    expect(result).toEqual({
      kind: "transition",
      record: {
        ...current,
        approvalStatus: "APPROVED",
        version: 5,
      },
    });
    expect(current).toEqual(record());
  });

  it.each([
    ["UNKNOWN", true, null],
    ["UNPLAYABLE", true, null],
    ["PLAYABLE", false, null],
    ["PLAYABLE", true, "2026-08-28T09:00:00.000Z"],
  ] as const)(
    "rejects approval when playability=%s, embeddable=%s, revokedAt=%s",
    (playability, embeddable, revokedAt) => {
      const current = record({ playability, embeddable, revokedAt });

      expect(
        planReviewTransition(current, {
          action: "APPROVE",
          expectedVersion: current.version,
        }),
      ).toEqual({
        kind: "conflict",
        code: "INVALID_TRANSITION",
        action: "APPROVE",
        currentStatus: "PENDING",
        currentVersion: 4,
      });
    },
  );

  it("rejects a pending record", () => {
    const current = record();

    expect(
      planReviewTransition(current, { action: "REJECT", expectedVersion: 4 }),
    ).toEqual({
      kind: "transition",
      record: {
        ...current,
        approvalStatus: "REJECTED",
        version: 5,
      },
    });
  });

  it("revokes an approved, non-revoked record", () => {
    const current = record({ approvalStatus: "APPROVED" });

    expect(
      planReviewTransition(current, {
        action: "REVOKE",
        expectedVersion: 4,
        occurredAt: "2026-08-28T10:00:00.000Z",
      }),
    ).toEqual({
      kind: "transition",
      record: {
        ...current,
        revokedAt: "2026-08-28T10:00:00.000Z",
        version: 5,
      },
    });
  });

  it.each([
    {
      action: "APPROVE" as const,
      current: record({ approvalStatus: "APPROVED" }),
    },
    {
      action: "REJECT" as const,
      current: record({ approvalStatus: "REJECTED" }),
    },
    {
      action: "REVOKE" as const,
      current: record({
        approvalStatus: "APPROVED",
        revokedAt: "2026-08-28T09:00:00.000Z",
      }),
    },
  ])("returns a typed conflict for duplicate $action", ({ action, current }) => {
    expect(
      planReviewTransition(current, {
        action,
        expectedVersion: current.version,
        occurredAt: "2026-08-28T10:00:00.000Z",
      }),
    ).toEqual({
      kind: "conflict",
      code: "INVALID_TRANSITION",
      action,
      currentStatus: current.approvalStatus,
      currentVersion: current.version,
    });
  });

  it.each(["RESTORE", "UNREVOKE"] as const)(
    "returns a typed conflict for unsupported %s action",
    (action) => {
      const current = record({ approvalStatus: "REJECTED" });

      expect(
        planReviewTransition(current, { action, expectedVersion: 4 }),
      ).toEqual({
        kind: "conflict",
        code: "INVALID_ACTION",
        action,
        currentStatus: "REJECTED",
        currentVersion: 4,
      });
    },
  );

  it("returns a version conflict before planning a transition", () => {
    const current = record();

    expect(
      planReviewTransition(current, { action: "APPROVE", expectedVersion: 3 }),
    ).toEqual({
      kind: "conflict",
      code: "VERSION_MISMATCH",
      action: "APPROVE",
      currentStatus: "PENDING",
      currentVersion: 4,
    });
  });

  it("allows only one of two concurrent planners with the same expected version", () => {
    const current = record();
    const approved = planReviewTransition(current, {
      action: "APPROVE",
      expectedVersion: 4,
    });

    expect(approved.kind).toBe("transition");

    if (approved.kind === "transition") {
      expect(
        planReviewTransition(approved.record, {
          action: "REJECT",
          expectedVersion: 4,
        }),
      ).toEqual({
        kind: "conflict",
        code: "VERSION_MISMATCH",
        action: "REJECT",
        currentStatus: "APPROVED",
        currentVersion: 5,
      });
    }
  });

  it("rejects versions that cannot be incremented in a PostgreSQL integer", () => {
    const maximum = record({ version: MAX_EXPECTED_REVIEW_VERSION });
    const overflow = record({ version: MAX_EXPECTED_REVIEW_VERSION + 1 });

    expect(
      planReviewTransition(maximum, {
        action: "APPROVE",
        expectedVersion: MAX_EXPECTED_REVIEW_VERSION,
      }),
    ).toMatchObject({
      kind: "transition",
      record: { version: MAX_EXPECTED_REVIEW_VERSION + 1 },
    });
    expect(
      planReviewTransition(overflow, {
        action: "APPROVE",
        expectedVersion: MAX_EXPECTED_REVIEW_VERSION + 1,
      }),
    ).toEqual({
      kind: "conflict",
      code: "VERSION_MISMATCH",
      action: "APPROVE",
      currentStatus: "PENDING",
      currentVersion: MAX_EXPECTED_REVIEW_VERSION + 1,
    });
  });

  it("rejects revoke without a valid explicit timestamp", () => {
    const current = record({ approvalStatus: "APPROVED" });

    expect(
      planReviewTransition(current, { action: "REVOKE", expectedVersion: 4 }),
    ).toMatchObject({ kind: "conflict", code: "INVALID_TRANSITION" });
    expect(
      planReviewTransition(current, {
        action: "REVOKE",
        expectedVersion: 4,
        occurredAt: "not-a-timestamp",
      }),
    ).toMatchObject({ kind: "conflict", code: "INVALID_TRANSITION" });
  });
});

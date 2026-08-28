import { describe, expect, it } from "vitest";

import {
  canonicalizeJson,
  createIdempotencyFingerprint,
  resolveIdempotency,
} from "./idempotency";

describe("idempotency", () => {
  it("creates the same hash regardless of object key insertion order", () => {
    const first = createIdempotencyFingerprint("review.approve", {
      candidateId: "candidate-1",
      expectedVersion: 2,
    });
    const second = createIdempotencyFingerprint("review.approve", {
      expectedVersion: 2,
      candidateId: "candidate-1",
    });

    expect(first).toEqual(second);
    expect(first.requestHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("preserves array order in canonical JSON and request hashes", () => {
    const first = createIdempotencyFingerprint("review.submit", {
      candidateIds: ["candidate-1", "candidate-2"],
    });
    const second = createIdempotencyFingerprint("review.submit", {
      candidateIds: ["candidate-2", "candidate-1"],
    });

    expect(first.requestHash).not.toBe(second.requestHash);
    expect(canonicalizeJson([1, 2])).toBe("[1,2]");
  });

  it("rejects values that are not canonical JSON", () => {
    expect(() => canonicalizeJson(undefined)).toThrow(
      "Unsupported value in canonical JSON.",
    );
    expect(() => canonicalizeJson({ callback: () => undefined })).toThrow(
      "Unsupported value in canonical JSON.",
    );
    expect(() => canonicalizeJson({ count: Number.NaN })).toThrow(
      "Unsupported value in canonical JSON.",
    );
    expect(() => canonicalizeJson({ date: new Date() })).toThrow(
      "Unsupported value in canonical JSON.",
    );

    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(() => canonicalizeJson(circular)).toThrow(
      "Unsupported value in canonical JSON.",
    );
  });

  it("rejects an empty idempotency operation", () => {
    expect(() => createIdempotencyFingerprint("", { candidateId: "candidate-1" })).toThrow(
      "Idempotency operation must be a non-empty string.",
    );
  });

  it("resolves a matching persisted fingerprint as replay", () => {
    const fingerprint = createIdempotencyFingerprint("review.approve", {
      candidateId: "candidate-1",
      expectedVersion: 2,
    });

    expect(resolveIdempotency(fingerprint, fingerprint)).toEqual({
      decision: "replay",
    });
  });

  it("resolves an absent key as new and mismatched operation or payload as conflict", () => {
    const stored = createIdempotencyFingerprint("review.approve", {
      candidateId: "candidate-1",
      expectedVersion: 2,
    });

    expect(
      resolveIdempotency(undefined, {
        ...stored,
      }),
    ).toEqual({ decision: "new" });
    expect(
      resolveIdempotency(
        stored,
        createIdempotencyFingerprint("review.approve", {
          candidateId: "candidate-1",
          expectedVersion: 3,
        }),
      ),
    ).toEqual({ decision: "conflict" });
    expect(
      resolveIdempotency(
        stored,
        createIdempotencyFingerprint("review.reject", {
          candidateId: "candidate-1",
          expectedVersion: 2,
        }),
      ),
    ).toEqual({ decision: "conflict" });
  });
});

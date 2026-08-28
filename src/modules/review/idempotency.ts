import { createHash } from "node:crypto";

import { CanonicalJsonError, type IdempotencyResolution } from "./errors";
import type {
  IdempotencyFingerprint,
  StoredIdempotencyRecord,
} from "./types";

function unsupportedJsonValue(): never {
  throw new CanonicalJsonError("Unsupported value in canonical JSON.");
}

function canonicalizeArray(value: readonly unknown[], ancestors: Set<object>): string {
  const propertyKeys = Object.keys(value);

  if (
    Object.getOwnPropertySymbols(value).length > 0 ||
    propertyKeys.length !== value.length
  ) {
    return unsupportedJsonValue();
  }

  const values = value.map((item, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));

    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
      return unsupportedJsonValue();
    }

    return canonicalizeJsonValue(item, ancestors);
  });

  return `[${values.join(",")}]`;
}

function canonicalizeObject(
  value: Record<string, unknown>,
  ancestors: Set<object>,
): string {
  const prototype = Object.getPrototypeOf(value);

  if (prototype !== Object.prototype && prototype !== null) {
    return unsupportedJsonValue();
  }

  const keys = Object.keys(value);

  if (
    Object.getOwnPropertySymbols(value).length > 0 ||
    Object.getOwnPropertyNames(value).length !== keys.length
  ) {
    return unsupportedJsonValue();
  }

  keys.sort();

  const properties = keys.map((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
      return unsupportedJsonValue();
    }

    return `${JSON.stringify(key)}:${canonicalizeJsonValue(
      descriptor.value,
      ancestors,
    )}`;
  });

  return `{${properties.join(",")}}`;
}

function canonicalizeJsonValue(value: unknown, ancestors: Set<object>): string {
  if (value === null) {
    return "null";
  }

  switch (typeof value) {
    case "boolean":
    case "string":
      return JSON.stringify(value);
    case "number":
      return Number.isFinite(value) ? JSON.stringify(value) : unsupportedJsonValue();
    case "object":
      if (ancestors.has(value)) {
        return unsupportedJsonValue();
      }

      ancestors.add(value);

      try {
        return Array.isArray(value)
          ? canonicalizeArray(value, ancestors)
          : canonicalizeObject(value as Record<string, unknown>, ancestors);
      } finally {
        ancestors.delete(value);
      }
    default:
      return unsupportedJsonValue();
  }
}

export function canonicalizeJson(value: unknown): string {
  return canonicalizeJsonValue(value, new Set());
}

export function createIdempotencyFingerprint(
  operation: string,
  payload: unknown,
): IdempotencyFingerprint {
  if (typeof operation !== "string" || operation.length === 0) {
    throw new CanonicalJsonError("Idempotency operation must be a non-empty string.");
  }

  const canonicalRequest = canonicalizeJson({ operation, payload });

  return {
    operation,
    requestHash: createHash("sha256").update(canonicalRequest, "utf8").digest("hex"),
  };
}

export function resolveIdempotency(
  stored: StoredIdempotencyRecord | undefined,
  fingerprint: IdempotencyFingerprint,
): IdempotencyResolution {
  if (!stored) {
    return { decision: "new" };
  }

  if (
    stored.operation === fingerprint.operation &&
    stored.requestHash === fingerprint.requestHash
  ) {
    return { decision: "replay" };
  }

  return { decision: "conflict" };
}

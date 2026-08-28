// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "@/server/logger";

describe("logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redacts sensitive fields at every object depth", () => {
    const write = vi.spyOn(console, "info").mockImplementation(() => undefined);

    logger.info("security.redaction", {
      authorization: "sensitive-value",
      nested: {
        apiKey: "sensitive-value",
        safe: "visible-value",
      },
    });

    expect(write).toHaveBeenCalledOnce();
    const entry = JSON.parse(String(write.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;

    expect(entry.authorization).toBe("[REDACTED]");
    expect(entry.nested).toEqual({
      apiKey: "[REDACTED]",
      safe: "visible-value",
    });
  });

  it("serializes errors without exposing their message", () => {
    const write = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    logger.warn("operation.failed", {
      error: new Error("private failure detail"),
    });

    const entry = JSON.parse(String(write.mock.calls[0]?.[0])) as {
      error: Record<string, unknown>;
    };

    expect(entry.error).toEqual({ name: "Error" });
    expect(JSON.stringify(entry)).not.toContain("private failure detail");
  });
});

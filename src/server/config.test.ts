// @vitest-environment node

import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { parseServerConfig } from "@/server/config";

const validEnvironment = {
  DATABASE_URL: "postgres://local:local@localhost:5432/my_youtube",
};

describe("parseServerConfig", () => {
  it("accepts the local development configuration", () => {
    expect(parseServerConfig(validEnvironment)).toMatchObject({
      NODE_ENV: "development",
      DEV_AUTH_ENABLED: false,
      YOUTUBE_ADAPTER: "unconfigured",
    });
  });

  it("rejects development authentication in production", () => {
    expect(() =>
      parseServerConfig({
        ...validEnvironment,
        NODE_ENV: "production",
        DEV_AUTH_ENABLED: "true",
      }),
    ).toThrow("DEV_AUTH_ENABLED must be false in production.");
  });

  it("rejects the fake YouTube adapter in production", () => {
    expect(() =>
      parseServerConfig({
        ...validEnvironment,
        NODE_ENV: "production",
        YOUTUBE_ADAPTER: "fake",
      }),
    ).toThrow("YOUTUBE_ADAPTER cannot be fake in production.");
  });

  it("requires an API key when the live adapter is selected", () => {
    expect(() =>
      parseServerConfig({
        ...validEnvironment,
        YOUTUBE_ADAPTER: "live",
      }),
    ).toThrow("YOUTUBE_API_KEY is required when YOUTUBE_ADAPTER is live.");
  });

  it("accepts a server-side API key with the live adapter", () => {
    const nonSecretTestKey = `not-a-secret-test-key-${randomUUID()}`;

    expect(
      parseServerConfig({
        ...validEnvironment,
        YOUTUBE_ADAPTER: "live",
        YOUTUBE_API_KEY: nonSecretTestKey,
      }),
    ).toMatchObject({
      YOUTUBE_ADAPTER: "live",
      YOUTUBE_API_KEY: nonSecretTestKey,
    });
  });
});

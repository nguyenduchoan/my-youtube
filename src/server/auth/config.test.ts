// @vitest-environment node

import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { getAuthRuntimeConfig } from "@/server/auth/config";

function secret(): string {
  return randomBytes(32).toString("base64url");
}

function developmentEnvironment(): Record<string, string> {
  return {
    NODE_ENV: "development",
    APP_ORIGIN: "http://localhost:3000",
    NEXTAUTH_URL: "http://localhost:3000",
    NEXTAUTH_SECRET: secret(),
    PIN_PEPPER: secret(),
    CSRF_SECRET: secret(),
    DEV_AUTH_ENABLED: "true",
    DEV_PARENT_AUTH_SUBJECT: "dev:parent",
  };
}

describe("auth runtime configuration", () => {
  it("does not validate environment values until the runtime reader is called", () => {
    expect(() => getAuthRuntimeConfig({})).toThrow(
      "APP_ORIGIN must be configured before authentication is used.",
    );
  });

  it("allows explicit development credentials without Google configuration", () => {
    expect(getAuthRuntimeConfig(developmentEnvironment())).toMatchObject({
      devAuthEnabled: true,
      devParentAuthSubject: "dev:parent",
      google: undefined,
    });
  });

  it("requires a configured development parent only when the provider is enabled", () => {
    const environment = developmentEnvironment();
    delete environment.DEV_PARENT_AUTH_SUBJECT;

    expect(() => getAuthRuntimeConfig(environment)).toThrow(
      "DEV_PARENT_AUTH_SUBJECT must be configured",
    );
  });

  it("requires HTTPS, Google credentials, and disabled development auth in production", () => {
    const production = {
      ...developmentEnvironment(),
      NODE_ENV: "production",
      APP_ORIGIN: "https://app.example.test",
      NEXTAUTH_URL: "https://app.example.test",
      DEV_AUTH_ENABLED: "false",
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: secret(),
    };

    expect(getAuthRuntimeConfig(production)).toMatchObject({
      devAuthEnabled: false,
      google: { clientId: "client-id" },
    });
    expect(() =>
      getAuthRuntimeConfig({
        ...production,
        APP_ORIGIN: "http://app.example.test",
        NEXTAUTH_URL: "http://app.example.test",
      }),
    ).toThrow("must use HTTPS in production");
    expect(() =>
      getAuthRuntimeConfig({ ...production, GOOGLE_CLIENT_SECRET: "" }),
    ).toThrow("Google credentials must be configured in production");
    expect(() =>
      getAuthRuntimeConfig({ ...production, DEV_AUTH_ENABLED: "true" }),
    ).toThrow("DEV_AUTH_ENABLED requires explicit development mode");
  });

  it("restricts credentialless development auth to explicit loopback development", () => {
    const development = developmentEnvironment();

    expect(() =>
      getAuthRuntimeConfig({
        ...development,
        NODE_ENV: "test",
      }),
    ).toThrow("DEV_AUTH_ENABLED requires explicit development mode");
    expect(() =>
      getAuthRuntimeConfig({
        ...development,
        APP_ORIGIN: "https://preview.example.test",
        NEXTAUTH_URL: "https://preview.example.test",
      }),
    ).toThrow("DEV_AUTH_ENABLED requires explicit development mode");

    const withoutNodeEnv = { ...development };
    delete withoutNodeEnv.NODE_ENV;
    expect(() => getAuthRuntimeConfig(withoutNodeEnv)).toThrow(
      "DEV_AUTH_ENABLED requires explicit development mode",
    );
  });
});

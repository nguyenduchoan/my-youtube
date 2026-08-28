// @vitest-environment node

import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  getAppOrigin,
  getCsrfSecret,
  getPinPepper,
} from "@/server/security/config";

describe("security configuration readers", () => {
  it("does not require security variables until their reader is called", () => {
    expect(() => getPinPepper({})).toThrow("PIN_PEPPER must be configured");
    expect(() => getCsrfSecret({})).toThrow("CSRF_SECRET must be configured");
    expect(() => getAppOrigin({})).toThrow("APP_ORIGIN must be configured");
  });

  it("returns configured non-empty secrets without exposing them in errors", () => {
    const environment = {
      PIN_PEPPER: randomBytes(32).toString("base64url"),
      CSRF_SECRET: randomBytes(32).toString("base64url"),
    };

    expect(getPinPepper(environment)).toBe(environment.PIN_PEPPER);
    expect(getCsrfSecret(environment)).toBe(environment.CSRF_SECRET);
  });

  it("requires an exact canonical HTTP(S) origin", () => {
    expect(getAppOrigin({ APP_ORIGIN: "https://app.example.test" })).toBe(
      "https://app.example.test",
    );
    expect(() => getAppOrigin({ APP_ORIGIN: "https://app.example.test/" })).toThrow(
      "canonical HTTP(S) origin",
    );
    expect(() => getAppOrigin({ APP_ORIGIN: "https://app.example.test/path" })).toThrow(
      "canonical HTTP(S) origin",
    );
    expect(() => getAppOrigin({ APP_ORIGIN: "ftp://app.example.test" })).toThrow(
      "canonical HTTP(S) origin",
    );
  });
});

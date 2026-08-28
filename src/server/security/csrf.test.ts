// @vitest-environment node

import { randomBytes, randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  createCsrfToken,
  csrfHeaders,
  getCsrfCookieOptions,
  requiresCsrfProtection,
  validateCsrfRequest,
  validateCsrfRequestFromEnvironment,
  verifyCsrfToken,
} from "@/server/security/csrf";

const appOrigin = "https://app.example.test";

function createSecret(): string {
  return randomBytes(32).toString("base64url");
}

function createRequest(
  headers: Record<string, string> = {},
  method = "POST",
): Request {
  return new Request(`${appOrigin}/api/admin/example`, {
    method,
    headers,
  });
}

function validHeaders(token: string): Record<string, string> {
  return {
    origin: appOrigin,
    "sec-fetch-site": "same-origin",
    "content-type": "application/json; charset=utf-8",
    [csrfHeaders.token]: token,
    cookie: `${csrfHeaders.cookie}=${token}`,
  };
}

describe("CSRF primitives", () => {
  it("uses a readable local cookie and a host-only production cookie", () => {
    expect(getCsrfCookieOptions("http://localhost:3000")).toEqual({
      name: "csrf",
      secure: false,
    });
    expect(getCsrfCookieOptions(appOrigin)).toEqual({
      name: "__Host-csrf",
      secure: true,
    });
  });

  it("does not require CSRF protection for safe methods", () => {
    expect(requiresCsrfProtection("GET")).toBe(false);
    expect(requiresCsrfProtection("HEAD")).toBe(false);
    expect(requiresCsrfProtection("OPTIONS")).toBe(false);
    expect(requiresCsrfProtection("POST")).toBe(true);
  });

  it("does not read runtime CSRF configuration for safe methods", () => {
    expect(
      validateCsrfRequestFromEnvironment(
        createRequest({}, "GET"),
        randomUUID(),
        {},
      ),
    ).toEqual({ valid: true });
  });

  it("binds each token to its opaque app session identifier", () => {
    const secret = createSecret();
    const appSessionId = randomUUID();
    const token = createCsrfToken(appSessionId, secret);

    expect(verifyCsrfToken(token, appSessionId, secret)).toBe(true);
    expect(verifyCsrfToken(token, randomUUID(), secret)).toBe(false);
    expect(verifyCsrfToken(token, appSessionId, createSecret())).toBe(false);
  });

  it("accepts an unsafe JSON request with matching origin, fetch metadata, and double-submit token", () => {
    const secret = createSecret();
    const appSessionId = randomUUID();
    const token = createCsrfToken(appSessionId, secret);

    expect(
      validateCsrfRequest(createRequest(validHeaders(token)), {
        appOrigin,
        appSessionId,
        csrfSecret: secret,
      }),
    ).toEqual({ valid: true });
    expect(
      validateCsrfRequest(
        createRequest({ ...validHeaders(token), "sec-fetch-site": "none" }),
        { appOrigin, appSessionId, csrfSecret: secret },
      ),
    ).toEqual({ valid: true });
  });

  it("rejects missing or mismatched Origin on unsafe requests", () => {
    const secret = createSecret();
    const appSessionId = randomUUID();
    const token = createCsrfToken(appSessionId, secret);
    const headers = validHeaders(token);
    const withoutOrigin = { ...headers };
    delete withoutOrigin.origin;

    expect(
      validateCsrfRequest(createRequest(withoutOrigin), {
        appOrigin,
        appSessionId,
        csrfSecret: secret,
      }),
    ).toEqual({ valid: false, reason: "origin" });
    expect(
      validateCsrfRequest(
        createRequest({ ...headers, origin: "https://attacker.example.test" }),
        { appOrigin, appSessionId, csrfSecret: secret },
      ),
    ).toEqual({ valid: false, reason: "origin" });
  });

  it("rejects missing or cross-site fetch metadata", () => {
    const secret = createSecret();
    const appSessionId = randomUUID();
    const token = createCsrfToken(appSessionId, secret);
    const headers = validHeaders(token);
    const withoutFetchSite = { ...headers };
    delete withoutFetchSite["sec-fetch-site"];

    expect(
      validateCsrfRequest(createRequest(withoutFetchSite), {
        appOrigin,
        appSessionId,
        csrfSecret: secret,
      }),
    ).toEqual({ valid: false, reason: "fetch-site" });
    expect(
      validateCsrfRequest(
        createRequest({ ...headers, "sec-fetch-site": "cross-site" }),
        { appOrigin, appSessionId, csrfSecret: secret },
      ),
    ).toEqual({ valid: false, reason: "fetch-site" });
  });

  it("rejects an unsafe request with a non-JSON content type or mismatched token", () => {
    const secret = createSecret();
    const appSessionId = randomUUID();
    const token = createCsrfToken(appSessionId, secret);
    const headers = validHeaders(token);

    expect(
      validateCsrfRequest(
        createRequest({ ...headers, "content-type": "text/plain" }),
        { appOrigin, appSessionId, csrfSecret: secret },
      ),
    ).toEqual({ valid: false, reason: "content-type" });
    expect(
      validateCsrfRequest(
        createRequest({
          ...headers,
          [csrfHeaders.token]: createCsrfToken(appSessionId, createSecret()),
        }),
        { appOrigin, appSessionId, csrfSecret: secret },
      ),
    ).toEqual({ valid: false, reason: "csrf-token" });
  });
});

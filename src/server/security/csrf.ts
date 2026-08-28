import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import {
  getAppOrigin,
  getCsrfSecret,
  type SecurityEnvironment,
} from "@/server/security/config";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_HEADER = "x-csrf-token";
const LOCAL_CSRF_COOKIE = "csrf";
const PRODUCTION_CSRF_COOKIE = "__Host-csrf";
const CSRF_TOKEN_PREFIX = "csrf-v1";
const ACCEPTED_FETCH_SITES = new Set(["same-origin", "none"]);

export type CsrfValidationFailure =
  | "origin"
  | "fetch-site"
  | "content-type"
  | "csrf-token";

export type CsrfValidationResult =
  | { valid: true }
  | { valid: false; reason: CsrfValidationFailure };

export interface CsrfValidationOptions {
  appOrigin: string;
  appSessionId: string;
  csrfSecret: string;
  cookieName?: string;
}

export interface CsrfCookieOptions {
  name: string;
  secure: boolean;
}

function isValidAppSessionId(appSessionId: string): boolean {
  return appSessionId.length > 0 && appSessionId.length <= 512;
}

function createExpectedToken(appSessionId: string, csrfSecret: string): string {
  return createHmac("sha256", csrfSecret)
    .update(`${CSRF_TOKEN_PREFIX}\0${appSessionId}`, "utf8")
    .digest("base64url");
}

function timingSafeTokenEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function getCsrfCookieOptions(appOrigin: string): CsrfCookieOptions {
  const secure = new URL(appOrigin).protocol === "https:";

  return {
    name: secure ? PRODUCTION_CSRF_COOKIE : LOCAL_CSRF_COOKIE,
    secure,
  };
}

function getCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  const matchingValues = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
    .map((part) => part.slice(name.length + 1));

  return matchingValues.length === 1 ? matchingValues[0] : undefined;
}

export function requiresCsrfProtection(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) {
    return false;
  }

  return contentType.split(";", 1)[0]?.trim().toLowerCase() === "application/json";
}

export function createCsrfToken(appSessionId: string, csrfSecret: string): string {
  if (!isValidAppSessionId(appSessionId)) {
    throw new Error("A non-empty app session identifier is required for CSRF tokens.");
  }

  if (csrfSecret.trim().length === 0) {
    throw new Error("CSRF_SECRET must be configured before this security operation.");
  }

  return createExpectedToken(appSessionId, csrfSecret);
}

export function verifyCsrfToken(
  token: string,
  appSessionId: string,
  csrfSecret: string,
): boolean {
  if (
    !isValidAppSessionId(appSessionId) ||
    csrfSecret.trim().length === 0 ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    return false;
  }

  return timingSafeTokenEquals(token, createExpectedToken(appSessionId, csrfSecret));
}

export function validateCsrfRequest(
  request: Request,
  options: CsrfValidationOptions,
): CsrfValidationResult {
  if (!requiresCsrfProtection(request.method)) {
    return { valid: true };
  }

  if (request.headers.get("origin") !== options.appOrigin) {
    return { valid: false, reason: "origin" };
  }

  const fetchSite = request.headers.get("sec-fetch-site");

  if (!fetchSite || !ACCEPTED_FETCH_SITES.has(fetchSite)) {
    return { valid: false, reason: "fetch-site" };
  }

  if (!isJsonContentType(request.headers.get("content-type"))) {
    return { valid: false, reason: "content-type" };
  }

  const headerToken = request.headers.get(CSRF_HEADER);
  const cookieToken = getCookieValue(
    request.headers.get("cookie"),
    options.cookieName ?? getCsrfCookieOptions(options.appOrigin).name,
  );

  if (
    !headerToken ||
    !cookieToken ||
    !timingSafeTokenEquals(headerToken, cookieToken) ||
    !verifyCsrfToken(
      headerToken,
      options.appSessionId,
      options.csrfSecret,
    )
  ) {
    return { valid: false, reason: "csrf-token" };
  }

  return { valid: true };
}

export function createCsrfTokenFromEnvironment(
  appSessionId: string,
  environment?: SecurityEnvironment,
): string {
  return createCsrfToken(appSessionId, getCsrfSecret(environment));
}

export function validateCsrfRequestFromEnvironment(
  request: Request,
  appSessionId: string,
  environment?: SecurityEnvironment,
): CsrfValidationResult {
  if (!requiresCsrfProtection(request.method)) {
    return { valid: true };
  }

  return validateCsrfRequest(request, {
    appOrigin: getAppOrigin(environment),
    appSessionId,
    csrfSecret: getCsrfSecret(environment),
  });
}

export const csrfHeaders = Object.freeze({
  token: CSRF_HEADER,
  cookie: PRODUCTION_CSRF_COOKIE,
});

// @vitest-environment node

import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createContentSecurityPolicy } from "@/server/security/content-security-policy";

describe("createContentSecurityPolicy", () => {
  it("restricts embedding and permits only the official YouTube surfaces", () => {
    const nonce = randomBytes(24).toString("base64");
    const policy = createContentSecurityPolicy(nonce, false);

    expect(policy).toContain(`script-src 'self' 'nonce-${nonce}' https://www.youtube.com`);
    expect(policy).toContain(
      "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    );
    expect(policy).toContain("img-src 'self' data: https://i.ytimg.com");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("upgrade-insecure-requests");
  });

  it("upgrades insecure requests only in production", () => {
    const nonce = randomBytes(24).toString("base64");

    expect(createContentSecurityPolicy(nonce, true)).toContain(
      "upgrade-insecure-requests",
    );
  });

  it("rejects malformed nonce values", () => {
    expect(() => createContentSecurityPolicy("not a nonce", false)).toThrow(
      "CSP nonce must be a non-empty base64 value.",
    );
  });
});

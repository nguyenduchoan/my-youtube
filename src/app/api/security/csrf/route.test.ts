// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { getAuthRuntimeConfig, resolveRequestContext } = vi.hoisted(() => ({
  getAuthRuntimeConfig: vi.fn(),
  resolveRequestContext: vi.fn(),
}));

vi.mock("@/server/auth/config", () => ({ getAuthRuntimeConfig }));
vi.mock("@/server/auth/request-context", () => ({ resolveRequestContext }));

import { GET } from "@/app/api/security/csrf/route";

const baseConfig = {
  appOrigin: "http://localhost:3000",
  csrfSecret: "csrf-secret",
};

describe("CSRF route", () => {
  it("sets a readable SameSite Lax local cookie without Secure or Domain", async () => {
    resolveRequestContext.mockResolvedValue({ appSessionId: "session-id" });
    getAuthRuntimeConfig.mockReturnValue(baseConfig);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ csrfToken: expect.any(String) });
    expect(response.headers.get("set-cookie")).toContain("csrf=");
    expect(response.headers.get("set-cookie")).toContain("Path=/");
    expect(response.headers.get("set-cookie")).toContain("SameSite=lax");
    expect(response.headers.get("set-cookie")).not.toContain("Secure");
    expect(response.headers.get("set-cookie")).not.toContain("Domain=");
  });

  it("uses a host-only secure cookie for HTTPS", async () => {
    resolveRequestContext.mockResolvedValue({ appSessionId: "session-id" });
    getAuthRuntimeConfig.mockReturnValue({
      ...baseConfig,
      appOrigin: "https://app.example.test",
    });

    const response = await GET();

    expect(response.headers.get("set-cookie")).toContain("__Host-csrf=");
    expect(response.headers.get("set-cookie")).toContain("Secure");
  });

  it("does not issue a token without an active application session", async () => {
    resolveRequestContext.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
  });
});

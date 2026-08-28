// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { getAuthRuntimeConfig, resolveRequestContext } = vi.hoisted(() => ({
  getAuthRuntimeConfig: vi.fn(),
  resolveRequestContext: vi.fn(),
}));

vi.mock("@/server/auth/config", () => ({ getAuthRuntimeConfig }));
vi.mock("@/server/auth/request-context", () => ({
  isParentRequestContext: (context: { kind?: string } | null) => context?.kind === "parent",
  isChildRequestContext: (context: { kind?: string } | null) => context?.kind === "child",
  resolveRequestContext,
}));

import { requireProtectedRequest } from "@/server/http/route-security";

const parentContext = {
  kind: "parent" as const,
  appSessionId: "session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  sessionVersion: 1,
};

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost:3000/api/session/mode/child", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: "{}",
  });
}

describe("protected route guard", () => {
  it("returns 401 before CSRF evaluation without a resolved app session", async () => {
    resolveRequestContext.mockResolvedValue(null);

    const result = await requireProtectedRequest(request(), "parent");

    if (!("response" in result)) {
      throw new Error("Expected an unauthorized response.");
    }
    expect(result.response.status).toBe(401);
  });

  it("rejects wrong mode and CSRF-negative mutations without calling services", async () => {
    resolveRequestContext.mockResolvedValue({ ...parentContext, kind: "child" });

    const wrongMode = await requireProtectedRequest(request(), "parent");
    if (!("response" in wrongMode)) {
      throw new Error("Expected a forbidden response.");
    }
    expect(wrongMode.response.status).toBe(403);

    resolveRequestContext.mockResolvedValue(parentContext);
    getAuthRuntimeConfig.mockReturnValue({
      appOrigin: "http://localhost:3000",
      csrfSecret: "csrf-secret",
    });
    const csrfNegative = await requireProtectedRequest(request(), "parent");
    if (!("response" in csrfNegative)) {
      throw new Error("Expected a forbidden response.");
    }
    expect(csrfNegative.response.status).toBe(403);
  });
});

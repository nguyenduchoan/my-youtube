// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireProtectedRequest, revokeCurrentSession } = vi.hoisted(() => ({
  requireProtectedRequest: vi.fn(),
  revokeCurrentSession: vi.fn(),
}));

vi.mock("@/server/http/route-security", () => ({ requireProtectedRequest }));
vi.mock("@/server/identity/service", () => ({ revokeCurrentSession }));

import { POST } from "@/app/api/session/revoke/route";

const childContext = {
  kind: "child" as const,
  appSessionId: "session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  childProfileId: "child-id",
  sessionVersion: 3,
};

function request(body: unknown = {}): Request {
  return new Request("http://localhost/api/session/revoke", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("session revoke route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows a protected child session to revoke itself", async () => {
    requireProtectedRequest.mockResolvedValue({ context: childContext });
    revokeCurrentSession.mockResolvedValue("success");

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(requireProtectedRequest).toHaveBeenCalledWith(expect.any(Request), "any");
    expect(revokeCurrentSession).toHaveBeenCalledWith(
      childContext,
      expect.any(String),
    );
  });

  it("rejects a non-empty request body before revocation", async () => {
    requireProtectedRequest.mockResolvedValue({ context: childContext });

    const response = await POST(request({ mode: "PARENT" }));

    expect(response.status).toBe(400);
    expect(revokeCurrentSession).not.toHaveBeenCalled();
  });
});

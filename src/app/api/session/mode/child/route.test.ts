// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { requireProtectedRequest, parseEmptyJson, enterChildMode } = vi.hoisted(() => ({
  requireProtectedRequest: vi.fn(),
  parseEmptyJson: vi.fn(),
  enterChildMode: vi.fn(),
}));

vi.mock("@/server/http/route-security", () => ({ requireProtectedRequest }));
vi.mock("@/server/http/json", () => ({ parseEmptyJson }));
vi.mock("@/server/identity/service", () => ({ enterChildMode }));

import { POST } from "@/app/api/session/mode/child/route";

function request(): Request {
  return new Request("http://localhost/api/session/mode/child", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
}

describe("child mode route", () => {
  it("does not reach the service after a CSRF or session guard denial", async () => {
    requireProtectedRequest.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden." }), { status: 403 }),
    });

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(enterChildMode).not.toHaveBeenCalled();
  });

  it("does not reach the service for an invalid JSON shape", async () => {
    requireProtectedRequest.mockResolvedValue({
      context: {
        kind: "parent",
        appSessionId: "session-id",
        householdId: "household-id",
        parentUserId: "parent-id",
        sessionVersion: 1,
      },
    });
    parseEmptyJson.mockResolvedValue(false);

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(enterChildMode).not.toHaveBeenCalled();
  });
});

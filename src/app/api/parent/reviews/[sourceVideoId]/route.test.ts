// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { createReviewServiceForRequest, requireProtectedRequest } = vi.hoisted(() => ({
  createReviewServiceForRequest: vi.fn(),
  requireProtectedRequest: vi.fn(),
}));

vi.mock("@/server/http/route-security", () => ({ requireProtectedRequest }));
vi.mock("@/server/video-services", () => ({ createReviewServiceForRequest }));

import { POST } from "@/app/api/parent/reviews/[sourceVideoId]/route";
import { MAX_EXPECTED_REVIEW_VERSION } from "@/modules/review/types";

const parentContext = {
  kind: "parent" as const,
  appSessionId: "session-id",
  householdId: "00000000-0000-4000-8000-000000000001",
  parentUserId: "00000000-0000-4000-8000-000000000002",
  sessionVersion: 1,
};
const sourceVideoId = "00000000-0000-4000-8000-000000000003";

function request(body: unknown): Request {
  return new Request(`http://localhost/api/parent/reviews/${sourceVideoId}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "browser-idempotency-key",
      "x-request-id": "request_identifier_123",
    },
    body: JSON.stringify(body),
  });
}

describe("parent review route", () => {
  it("does not construct review service when the parent guard rejects a role mismatch", async () => {
    requireProtectedRequest.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden." }), { status: 403 }),
    });

    const response = await POST(request({ action: "APPROVE", expectedVersion: 1 }), {
      params: Promise.resolve({ sourceVideoId }),
    });

    expect(response.status).toBe(403);
    expect(createReviewServiceForRequest).not.toHaveBeenCalled();
  });

  it("rejects malformed action input before calling the review service", async () => {
    requireProtectedRequest.mockResolvedValue({ context: parentContext });

    const response = await POST(request({ action: "REVOKE", expectedVersion: 1 }), {
      params: Promise.resolve({ sourceVideoId }),
    });

    expect(response.status).toBe(400);
    expect(createReviewServiceForRequest).not.toHaveBeenCalled();
  });

  it("rejects expected versions that cannot be incremented by PostgreSQL", async () => {
    requireProtectedRequest.mockResolvedValue({ context: parentContext });

    const response = await POST(
      request({
        action: "APPROVE",
        expectedVersion: MAX_EXPECTED_REVIEW_VERSION + 1,
      }),
      { params: Promise.resolve({ sourceVideoId }) },
    );

    expect(response.status).toBe(400);
    expect(createReviewServiceForRequest).not.toHaveBeenCalled();
  });

  it("sends the expected version to the parent-scoped review service", async () => {
    const execute = vi.fn().mockResolvedValue({
      status: 200,
      body: { outcome: "APPROVED" },
    });
    requireProtectedRequest.mockResolvedValue({ context: parentContext });
    createReviewServiceForRequest.mockReturnValue({ execute });

    const response = await POST(request({ action: "APPROVE", expectedVersion: 4 }), {
      params: Promise.resolve({ sourceVideoId }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ outcome: "APPROVED" });
    expect(execute).toHaveBeenCalledWith({
      householdId: parentContext.householdId,
      parentUserId: parentContext.parentUserId,
      sourceVideoId,
      action: "APPROVE",
      expectedVersion: 4,
      idempotencyKey: "browser-idempotency-key",
      requestId: "request_identifier_123",
    });
  });
});

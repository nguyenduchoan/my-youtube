// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { createReviewServiceForRequest, requireProtectedRequest } = vi.hoisted(() => ({
  createReviewServiceForRequest: vi.fn(),
  requireProtectedRequest: vi.fn(),
}));

vi.mock("@/server/http/route-security", () => ({ requireProtectedRequest }));
vi.mock("@/server/video-services", () => ({ createReviewServiceForRequest }));

import { POST } from "@/app/api/parent/reviews/[sourceVideoId]/revoke/route";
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
  return new Request(`http://localhost/api/parent/reviews/${sourceVideoId}/revoke`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "browser-idempotency-key",
      "x-request-id": "request_identifier_123",
    },
    body: JSON.stringify(body),
  });
}

describe("parent revoke route", () => {
  it("rejects an empty revoke reason before calling the review service", async () => {
    requireProtectedRequest.mockResolvedValue({ context: parentContext });

    const response = await POST(request({ expectedVersion: 4, reason: "   " }), {
      params: Promise.resolve({ sourceVideoId }),
    });

    expect(response.status).toBe(400);
    expect(createReviewServiceForRequest).not.toHaveBeenCalled();
  });

  it("rejects expected versions that cannot be incremented by PostgreSQL", async () => {
    requireProtectedRequest.mockResolvedValue({ context: parentContext });

    const response = await POST(
      request({
        expectedVersion: MAX_EXPECTED_REVIEW_VERSION + 1,
        reason: "No longer suitable",
      }),
      { params: Promise.resolve({ sourceVideoId }) },
    );

    expect(response.status).toBe(400);
    expect(createReviewServiceForRequest).not.toHaveBeenCalled();
  });

  it("uses the server-resolved parent context for revocation", async () => {
    const execute = vi.fn().mockResolvedValue({ status: 200, body: { outcome: "REVOKED" } });
    requireProtectedRequest.mockResolvedValue({ context: parentContext });
    createReviewServiceForRequest.mockReturnValue({ execute });

    const response = await POST(request({ expectedVersion: 4, reason: "No longer suitable" }), {
      params: Promise.resolve({ sourceVideoId }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ outcome: "REVOKED" });
    expect(execute).toHaveBeenCalledWith({
      householdId: parentContext.householdId,
      parentUserId: parentContext.parentUserId,
      sourceVideoId,
      action: "REVOKE",
      expectedVersion: 4,
      reason: "No longer suitable",
      idempotencyKey: "browser-idempotency-key",
      requestId: "request_identifier_123",
    });
  });
});

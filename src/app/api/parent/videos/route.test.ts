// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

const { createAddVideoServiceForRequest, requireProtectedRequest } = vi.hoisted(() => ({
  createAddVideoServiceForRequest: vi.fn(),
  requireProtectedRequest: vi.fn(),
}));

vi.mock("@/server/http/route-security", () => ({ requireProtectedRequest }));
vi.mock("@/server/video-services", () => ({ createAddVideoServiceForRequest }));

import { POST } from "@/app/api/parent/videos/route";

const parentContext = {
  kind: "parent" as const,
  appSessionId: "session-id",
  householdId: "00000000-0000-4000-8000-000000000001",
  parentUserId: "00000000-0000-4000-8000-000000000002",
  sessionVersion: 1,
};

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/parent/videos", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-request-id": "request_identifier_123",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("parent video intake route", () => {
  it("does not construct the service after a CSRF or parent-context denial", async () => {
    requireProtectedRequest.mockResolvedValue({
      response: new Response(JSON.stringify({ error: "Forbidden." }), { status: 403 }),
    });

    const response = await POST(request({ input: "dQw4w9WgXcQ" }));

    expect(response.status).toBe(403);
    expect(response.headers.get("x-request-id")).toBe("request_identifier_123");
    expect(createAddVideoServiceForRequest).not.toHaveBeenCalled();
  });

  it("rejects an invalid strict body before adapter-backed service construction", async () => {
    requireProtectedRequest.mockResolvedValue({ context: parentContext });

    const response = await POST(request({ input: "dQw4w9WgXcQ", householdId: "attacker-value" }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ code: "INVALID_REQUEST" });
    expect(createAddVideoServiceForRequest).not.toHaveBeenCalled();
  });

  it("passes only server-resolved parent scope and returns a safe pending result", async () => {
    const execute = vi.fn().mockResolvedValue({
      status: 201,
      body: {
        outcome: "PENDING",
        created: true,
        sourceVideoId: "00000000-0000-4000-8000-000000000003",
        video: { title: "Never exposed by this route" },
      },
    });
    requireProtectedRequest.mockResolvedValue({ context: parentContext });
    createAddVideoServiceForRequest.mockResolvedValue({ execute });

    const response = await POST(
      request(
        { input: "dQw4w9WgXcQ" },
        { "idempotency-key": "browser-idempotency-key" },
      ),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      outcome: "PENDING",
      sourceVideoId: "00000000-0000-4000-8000-000000000003",
      created: true,
    });
    expect(execute).toHaveBeenCalledWith({
      householdId: parentContext.householdId,
      parentUserId: parentContext.parentUserId,
      rawVideoInput: "dQw4w9WgXcQ",
      idempotencyKey: "browser-idempotency-key",
      requestId: "request_identifier_123",
    });
  });

  it("returns the actual state for an existing reviewed video", async () => {
    const execute = vi.fn().mockResolvedValue({
      status: 200,
      body: {
        outcome: "REVOKED",
        created: false,
        sourceVideoId: "00000000-0000-4000-8000-000000000003",
      },
    });
    requireProtectedRequest.mockResolvedValue({ context: parentContext });
    createAddVideoServiceForRequest.mockResolvedValue({ execute });

    const response = await POST(
      request(
        { input: "dQw4w9WgXcQ" },
        { "idempotency-key": "browser-idempotency-key" },
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      outcome: "REVOKED",
      created: false,
      sourceVideoId: "00000000-0000-4000-8000-000000000003",
    });
  });

  it("marks an idempotent add replay with HTTP 200", async () => {
    const execute = vi.fn().mockResolvedValue({
      status: 200,
      body: {
        outcome: "PENDING",
        sourceVideoId: "00000000-0000-4000-8000-000000000003",
        replayed: true,
      },
    });
    requireProtectedRequest.mockResolvedValue({ context: parentContext });
    createAddVideoServiceForRequest.mockResolvedValue({ execute });

    const response = await POST(
      request({ input: "dQw4w9WgXcQ" }, { "idempotency-key": "browser-idempotency-key" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      outcome: "PENDING",
      sourceVideoId: "00000000-0000-4000-8000-000000000003",
      replayed: true,
    });
  });
});

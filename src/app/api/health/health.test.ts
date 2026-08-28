// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

const { checkDatabaseReadiness } = vi.hoisted(() => ({
  checkDatabaseReadiness: vi.fn(),
}));

vi.mock("@/server/database", () => ({
  checkDatabaseReadiness,
}));

import { GET as live } from "@/app/api/health/live/route";
import { GET as ready } from "@/app/api/health/ready/route";

function request(requestId?: string): Request {
  const headers = new Headers();

  if (requestId) {
    headers.set("x-request-id", requestId);
  }

  return new Request("http://localhost/api/health", { headers });
}

describe("health routes", () => {
  beforeEach(() => {
    checkDatabaseReadiness.mockReset();
  });

  it("reports liveness without querying the database", async () => {
    const response = live(request("request-id-00000001"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
    expect(response.headers.get("x-request-id")).toBe("request-id-00000001");
    expect(checkDatabaseReadiness).not.toHaveBeenCalled();
  });

  it("reports ready after the database check succeeds", async () => {
    checkDatabaseReadiness.mockResolvedValue(undefined);

    const response = await ready(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ready" });
    expect(response.headers.get("x-request-id")).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });

  it("reports not ready when the database check fails", async () => {
    checkDatabaseReadiness.mockRejectedValue(new Error("connection failed"));

    const response = await ready(request());

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ status: "not_ready" });
  });
});

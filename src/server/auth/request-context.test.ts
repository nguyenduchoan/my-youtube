// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import {
  resolveRequestContext,
  type RequestContextDependencies,
} from "@/server/auth/request-context";
import type { DatabaseExecutor } from "@/server/persistence/repository";
import type { AppSession } from "@/server/persistence/types";

const activeParentSession: AppSession = {
  id: "opaque-session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  childProfileId: null,
  mode: "PARENT",
  version: 2,
  expiresAt: new Date("2026-08-28T20:00:00.000Z"),
  revokedAt: null,
  createdAt: new Date("2026-08-28T12:00:00.000Z"),
  updatedAt: new Date("2026-08-28T12:00:00.000Z"),
};

function dependencies(session: AppSession | null): RequestContextDependencies {
  return {
    getSession: vi.fn().mockResolvedValue({ appSessionId: "opaque-session-id" }),
    withExecutor: (work) => work({} as DatabaseExecutor),
    findActiveAppSessionByOpaqueId: vi.fn().mockResolvedValue(session),
  };
}

describe("request context", () => {
  it("derives parent capability and household only from the opaque app session", async () => {
    await expect(resolveRequestContext(dependencies(activeParentSession))).resolves.toEqual({
      kind: "parent",
      appSessionId: "opaque-session-id",
      householdId: "household-id",
      parentUserId: "parent-id",
      sessionVersion: 2,
    });
  });

  it("derives child capability from the live server record", async () => {
    await expect(
      resolveRequestContext(
        dependencies({
          ...activeParentSession,
          mode: "CHILD",
          childProfileId: "child-id",
        }),
      ),
    ).resolves.toMatchObject({ kind: "child", childProfileId: "child-id" });
  });

  it("fails closed for missing, inactive, or structurally inconsistent sessions", async () => {
    await expect(resolveRequestContext(dependencies(null))).resolves.toBeNull();
    await expect(
      resolveRequestContext({
        ...dependencies(activeParentSession),
        getSession: vi.fn().mockResolvedValue({}),
      }),
    ).resolves.toBeNull();
    await expect(
      resolveRequestContext(
        dependencies({ ...activeParentSession, mode: "CHILD", childProfileId: null }),
      ),
    ).resolves.toBeNull();
  });
});

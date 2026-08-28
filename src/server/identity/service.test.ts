// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

import {
  enterChildMode,
  exitChildMode,
  revokeCurrentSession,
  setChildPin,
  type IdentityDataAccess,
} from "@/server/identity/service";
import type { ChildRequestContext, ParentRequestContext } from "@/server/auth/request-context";
import type { AppSession, ChildProfile, PinRateLimit } from "@/server/persistence/types";

const now = new Date("2026-08-28T12:00:00.000Z");
const parentContext: ParentRequestContext = {
  kind: "parent",
  appSessionId: "session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  sessionVersion: 3,
};
const childContext: ChildRequestContext = {
  ...parentContext,
  kind: "child",
  childProfileId: "child-id",
};
const parentSession: AppSession = {
  id: "session-id",
  householdId: "household-id",
  parentUserId: "parent-id",
  childProfileId: null,
  mode: "PARENT",
  version: 3,
  expiresAt: new Date("2026-08-28T20:00:00.000Z"),
  revokedAt: null,
  createdAt: now,
  updatedAt: now,
};
const childSession: AppSession = {
  ...parentSession,
  childProfileId: "child-id",
  mode: "CHILD",
};
const childProfile: ChildProfile = {
  id: "child-id",
  householdId: "household-id",
  profileKey: "child",
  pinVerifier: "scrypt-v1$aaaaaaaaaaaaaaaaaaaaaa$bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  version: 4,
  createdAt: now,
  updatedAt: now,
};
const resetRate: PinRateLimit = {
  householdId: "household-id",
  childProfileId: "child-id",
  failedAttempts: 0,
  windowStartedAt: null,
  lockedUntil: null,
  verificationToken: null,
  verificationExpiresAt: null,
  version: 1,
  updatedAt: now,
};

function dataAccess(overrides: Partial<IdentityDataAccess> = {}): IdentityDataAccess {
  let currentRate: PinRateLimit | null = null;

  return {
    withExecutor: (work) => work({} as never),
    withTransaction: (work) => work({} as never),
    findActiveAppSessionById: vi.fn().mockResolvedValue(parentSession),
    findChildProfileById: vi.fn().mockResolvedValue(childProfile),
    findChildProfileForHousehold: vi.fn().mockResolvedValue(childProfile),
    findPinRateLimit: vi.fn().mockImplementation(async () => currentRate),
    updateChildPinVerifier: vi.fn().mockResolvedValue(childProfile),
    updateAppSessionMode: vi.fn().mockResolvedValue({ ...childSession, mode: "PARENT", childProfileId: null, version: 4 }),
    revokeAppSession: vi.fn(),
    reservePinVerification: vi.fn().mockImplementation(async (_executor, input) => {
      currentRate = {
        ...resetRate,
        version: input.expectedVersion === null ? 0 : input.expectedVersion + 1,
        verificationToken: input.reservationToken,
        verificationExpiresAt: input.leaseExpiresAt,
      };
      return currentRate;
    }),
    finalizePinVerification: vi.fn().mockImplementation(async (_executor, input) => {
      currentRate = {
        ...resetRate,
        failedAttempts: input.failedAttempts,
        windowStartedAt: input.windowStartedAt,
        lockedUntil: input.lockedUntil,
        version: input.expectedVersion + 1,
      };
      return currentRate;
    }),
    releasePinVerification: vi.fn().mockImplementation(async (_executor, input) => {
      currentRate = { ...resetRate, version: input.expectedVersion + 1 };
      return currentRate;
    }),
    upsertPinRateLimit: vi.fn().mockResolvedValue(resetRate),
    insertAuditEvent: vi.fn().mockResolvedValue({}),
    ...overrides,
  } as IdentityDataAccess;
}

describe("identity PIN services", () => {
  it("enters child mode with the server-resolved household child only", async () => {
    const access = dataAccess();

    await expect(
      enterChildMode(parentContext, "request-id", { dataAccess: access }),
    ).resolves.toBe("success");

    expect(access.findChildProfileForHousehold).toHaveBeenCalledWith(
      expect.anything(),
      "household-id",
    );
    expect(access.updateAppSessionMode).toHaveBeenCalledWith(
      expect.anything(),
      {
        householdId: "household-id",
        sessionId: "session-id",
        expectedVersion: 3,
        mode: "CHILD",
        childProfileId: "child-id",
      },
    );
  });

  it("does not enter child mode until an exit PIN has been configured", async () => {
    const access = dataAccess({
      findChildProfileForHousehold: vi.fn().mockResolvedValue({
        ...childProfile,
        pinVerifier: null,
      }),
    });

    await expect(
      enterChildMode(parentContext, "request-id", { dataAccess: access }),
    ).resolves.toBe("invalid");

    expect(access.updateAppSessionMode).not.toHaveBeenCalled();
  });

  it("derives the PIN verifier before the short transaction and atomically resets rate state", async () => {
    const ordering: string[] = [];
    const access = dataAccess({
      withTransaction: async (work) => {
        ordering.push("transaction");
        return work({} as never);
      },
    });

    await expect(
      setChildPin(parentContext, "123456", "request-id", {
        dataAccess: access,
        crypto: {
          hashPin: async () => {
            ordering.push("hash");
            return "new-verifier";
          },
          verifyPin: vi.fn(),
        },
        getPepper: () => "pepper",
      }),
    ).resolves.toBe("success");

    expect(ordering).toEqual(["hash", "transaction"]);
    expect(access.updateChildPinVerifier).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ expectedVersion: 4, pinVerifier: "new-verifier" }),
    );
    expect(access.upsertPinRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ failedAttempts: 0, windowStartedAt: null, lockedUntil: null }),
    );
    expect(access.insertAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "CHILD_PIN_SET", outcome: "SUCCESS" }),
    );
  });

  it("verifies PIN outside the transaction then transitions the same active session without extending expiry", async () => {
    const ordering: string[] = [];
    const access = dataAccess({
      withTransaction: async (work) => {
        ordering.push("transaction");
        return work({} as never);
      },
      findActiveAppSessionById: vi.fn().mockResolvedValue(childSession),
    });

    await expect(
      exitChildMode(childContext, "123456", "request-id", {
        dataAccess: access,
        crypto: {
          hashPin: vi.fn(),
          verifyPin: async () => {
            ordering.push("verify");
            return true;
          },
        },
        getPepper: () => "pepper",
        now: () => now,
      }),
    ).resolves.toBe("success");

    expect(ordering).toEqual(["transaction", "verify", "transaction"]);
    expect(access.updateAppSessionMode).toHaveBeenCalledWith(
      expect.anything(),
      {
        householdId: "household-id",
        sessionId: "session-id",
        expectedVersion: 3,
        mode: "PARENT",
      },
    );
    expect(access.updateAppSessionMode).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ expiresAt: expect.anything() }),
    );
    expect(access.insertAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "CHILD_MODE_EXITED", outcome: "SUCCESS" }),
    );
  });

  it("persists a wrong attempt and does not transition the session", async () => {
    const access = dataAccess({
      findActiveAppSessionById: vi.fn().mockResolvedValue(childSession),
    });

    await expect(
      exitChildMode(childContext, "000000", "request-id", {
        dataAccess: access,
        crypto: { hashPin: vi.fn(), verifyPin: vi.fn().mockResolvedValue(false) },
        getPepper: () => "pepper",
        now: () => now,
      }),
    ).resolves.toBe("invalid");

    expect(access.finalizePinVerification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ failedAttempts: 1 }),
    );
    expect(access.updateAppSessionMode).not.toHaveBeenCalled();
    expect(access.insertAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "CHILD_MODE_EXIT_DENIED", outcome: "DENIED" }),
    );
  });

  it.each([
    ["parent", parentContext, parentSession],
    ["child", childContext, childSession],
  ] as const)("revokes the current %s session", async (_kind, context, session) => {
    const access = dataAccess({
      findActiveAppSessionById: vi.fn().mockResolvedValue(session),
      revokeAppSession: vi.fn().mockResolvedValue({
        ...session,
        revokedAt: now,
        version: session.version + 1,
      }),
    });

    await expect(
      revokeCurrentSession(context, "request-id", { dataAccess: access }),
    ).resolves.toBe("success");
    expect(access.revokeAppSession).toHaveBeenCalledWith(
      expect.anything(),
      context.householdId,
      context.appSessionId,
      session.version,
    );
    expect(access.insertAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "APP_SESSION_REVOKED",
        resourceType: "APP_SESSION",
      }),
    );
  });

  it("does not run a second PIN verification while a household lease is active", async () => {
    const verifyPin = vi.fn();
    const activeReservation: PinRateLimit = {
      ...resetRate,
      verificationToken: "00000000-0000-4000-8000-000000000001",
      verificationExpiresAt: new Date(now.getTime() + 30_000),
    };
    const access = dataAccess({
      findActiveAppSessionById: vi.fn().mockResolvedValue(childSession),
      findPinRateLimit: vi.fn().mockResolvedValue(activeReservation),
    });

    await expect(
      exitChildMode(childContext, "123456", "request-id", {
        dataAccess: access,
        crypto: { hashPin: vi.fn(), verifyPin },
        getPepper: () => "pepper",
        now: () => now,
      }),
    ).resolves.toBe("cooldown");

    expect(verifyPin).not.toHaveBeenCalled();
    expect(access.reservePinVerification).not.toHaveBeenCalled();
  });

  it("rejects a cooldown before performing expensive PIN verification", async () => {
    const cooldownRate: PinRateLimit = {
      ...resetRate,
      failedAttempts: 5,
      windowStartedAt: now,
      lockedUntil: new Date(now.getTime() + 60_000),
    };
    const verifyPin = vi.fn();
    const withTransaction = vi.fn(async (work) => work({} as never));
    const access = dataAccess({
      findActiveAppSessionById: vi.fn().mockResolvedValue(childSession),
      findPinRateLimit: vi.fn().mockResolvedValue(cooldownRate),
      withTransaction,
    });

    await expect(
      exitChildMode(childContext, "123456", "request-id", {
        dataAccess: access,
        crypto: { hashPin: vi.fn(), verifyPin },
        getPepper: () => "pepper",
        now: () => now,
      }),
    ).resolves.toBe("cooldown");

    expect(verifyPin).not.toHaveBeenCalled();
    expect(withTransaction).toHaveBeenCalledOnce();
    expect(access.reservePinVerification).not.toHaveBeenCalled();
  });
});

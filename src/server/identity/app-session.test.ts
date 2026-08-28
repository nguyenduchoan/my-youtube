// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  authorizeChildSession,
  authorizeParentSession,
  authorizeSessionTransition,
  isActiveAppSession,
  isSessionAuthorizedForHousehold,
  type ChildAppSession,
  type ParentAppSession,
} from "@/server/identity/app-session";

const now = new Date("2026-08-28T12:00:00.000Z");

function parentSession(overrides: Partial<ParentAppSession> = {}): ParentAppSession {
  return {
    id: "app-session",
    householdId: "household-a",
    parentPrincipalId: "parent-principal",
    childProfileId: null,
    mode: "PARENT",
    expiresAt: new Date(now.getTime() + 60_000),
    revokedAt: null,
    ...overrides,
  };
}

function childSession(overrides: Partial<ChildAppSession> = {}): ChildAppSession {
  return {
    id: "app-session",
    householdId: "household-a",
    parentPrincipalId: "parent-principal",
    childProfileId: "child-profile",
    mode: "CHILD",
    expiresAt: new Date(now.getTime() + 60_000),
    revokedAt: null,
    ...overrides,
  };
}

describe("app session domain guards", () => {
  it("fails closed for an expired or revoked session", () => {
    expect(
      isActiveAppSession(parentSession({ expiresAt: new Date(now) }), now),
    ).toBe(false);
    expect(
      isActiveAppSession(parentSession({ revokedAt: new Date(now) }), now),
    ).toBe(false);
    expect(
      authorizeParentSession(
        parentSession({ expiresAt: new Date(now.getTime() - 1) }),
        now,
      ),
    ).toEqual({ authorized: false, reason: "inactive" });
  });

  it("enforces parent and child mode guards", () => {
    const parent = parentSession();
    const child = childSession();

    expect(authorizeParentSession(parent, now)).toMatchObject({
      authorized: true,
      session: parent,
    });
    expect(authorizeChildSession(child, now)).toMatchObject({
      authorized: true,
      session: child,
    });
    expect(authorizeParentSession(child, now)).toEqual({
      authorized: false,
      reason: "mode",
    });
    expect(authorizeChildSession(parent, now)).toEqual({
      authorized: false,
      reason: "mode",
    });
  });

  it("only authorizes the server-resolved session household", () => {
    const session = parentSession();

    expect(isSessionAuthorizedForHousehold(session, "household-a", now)).toBe(
      true,
    );
    expect(isSessionAuthorizedForHousehold(session, "household-b", now)).toBe(
      false,
    );
  });

  it("allows a parent to enter child mode only for a resolved child in its household", () => {
    const session = parentSession();

    expect(
      authorizeSessionTransition(
        session,
        {
          type: "ENTER_CHILD_MODE",
          child: {
            householdId: "household-a",
            childProfileId: "child-profile",
          },
        },
        now,
      ),
    ).toEqual({ authorized: true, targetMode: "CHILD" });
    expect(
      authorizeSessionTransition(
        session,
        {
          type: "ENTER_CHILD_MODE",
          child: {
            householdId: "household-b",
            childProfileId: "child-profile",
          },
        },
        now,
      ),
    ).toEqual({ authorized: false, reason: "invalid-transition" });
  });

  it("allows PIN-verified child exit on the same active session without dropping parent identity", () => {
    const session = childSession();
    const transition = authorizeSessionTransition(
      session,
      { type: "EXIT_CHILD_MODE", pinVerified: true },
      now,
    );

    expect(transition).toEqual({ authorized: true, targetMode: "PARENT" });
    expect(session.parentPrincipalId).toBe("parent-principal");
    expect(session.householdId).toBe("household-a");
    expect(session.childProfileId).toBe("child-profile");
  });

  it("rejects unverified PIN exit and inactive child sessions", () => {
    const session = childSession();

    expect(
      authorizeSessionTransition(
        session,
        { type: "EXIT_CHILD_MODE", pinVerified: false },
        now,
      ),
    ).toEqual({ authorized: false, reason: "invalid-transition" });
    expect(
      authorizeSessionTransition(
        childSession({ expiresAt: new Date(now.getTime() - 1) }),
        { type: "EXIT_CHILD_MODE", pinVerified: true },
        now,
      ),
    ).toEqual({ authorized: false, reason: "inactive" });
    expect(
      authorizeSessionTransition(
        childSession({ revokedAt: new Date(now) }),
        { type: "EXIT_CHILD_MODE", pinVerified: true },
        now,
      ),
    ).toEqual({ authorized: false, reason: "inactive" });
  });
});

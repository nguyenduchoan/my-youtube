// @vitest-environment node

import { randomBytes } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  createAuthOptions,
  resolveGooglePrincipal,
  type AuthDataAccess,
} from "@/server/auth/options";
import type { AuthRuntimeConfig } from "@/server/auth/config";
import type { DatabaseExecutor } from "@/server/persistence/repository";

const config: AuthRuntimeConfig = {
  nodeEnv: "development",
  appOrigin: "http://localhost:3000",
  nextAuthUrl: "http://localhost:3000",
  nextAuthSecret: randomBytes(32).toString("base64url"),
  csrfSecret: randomBytes(32).toString("base64url"),
  pinPepper: randomBytes(32).toString("base64url"),
  devAuthEnabled: true,
  devParentAuthSubject: "dev:parent",
};

const parent = {
  id: "parent-id",
  householdId: "household-id",
  authSubject: "dev:parent",
  createdAt: new Date("2026-08-28T00:00:00.000Z"),
};

function dataAccess(overrides: Partial<AuthDataAccess> = {}): AuthDataAccess {
  return {
    withExecutor: (work) => work({} as DatabaseExecutor),
    withTransaction: (work) => work({} as DatabaseExecutor),
    findParentUserByAuthSubject: vi.fn().mockResolvedValue(parent),
    createAppSession: vi.fn().mockResolvedValue({ id: "opaque-session-id" }),
    findActiveAppSessionByOpaqueId: vi.fn().mockResolvedValue({ id: "opaque-session-id" }),
    revokeAppSession: vi.fn().mockResolvedValue(null),
    insertAuditEvent: vi.fn().mockResolvedValue({ id: "audit-id" }),
    ...overrides,
  };
}

describe("Auth.js options", () => {
  it("only enables the configured providers", () => {
    const devOptions = createAuthOptions(config, dataAccess());
    expect(devOptions.providers).toHaveLength(1);
    expect(devOptions.providers[0]?.type).toBe("credentials");

    const googleOptions = createAuthOptions(
      {
        ...config,
        devAuthEnabled: false,
        devParentAuthSubject: undefined,
        google: {
          clientId: "client-id",
          clientSecret: randomBytes(32).toString("base64url"),
        },
      },
      dataAccess(),
    );
    expect(googleOptions.providers).toHaveLength(1);
    expect(googleOptions.providers[0]?.id).toBe("google");
  });

  it("uses the Google subject rather than email and retains verification metadata only as input", () => {
    expect(
      resolveGooglePrincipal({
        sub: "google-subject",
        email: "untrusted@example.test",
        email_verified: true,
      }),
    ).toEqual({ authSubject: "google:google-subject", emailVerified: true });
    expect(
      resolveGooglePrincipal({ sub: "google-subject", email_verified: false }),
    ).toBeNull();
    expect(resolveGooglePrincipal({ email: "untrusted@example.test" })).toBeNull();
  });

  it("creates a fresh opaque app session and strips default JWT claims", async () => {
    const access = dataAccess();
    const options = createAuthOptions(config, access);
    const jwt = options.callbacks?.jwt;

    if (!jwt) {
      throw new Error("JWT callback was not configured.");
    }

    await expect(
      jwt({
        token: {
          name: "Parent name",
          email: "parent@example.test",
          picture: "https://image.example.test/parent",
          sub: "provider-subject",
        },
        user: { id: "dev:parent" },
        account: { provider: "credentials", providerAccountId: "dev:parent", type: "credentials" },
      } as never),
    ).resolves.toEqual({ appSessionId: "opaque-session-id" });
    expect(access.createAppSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        householdId: "household-id",
        parentUserId: "parent-id",
        mode: "PARENT",
      }),
    );
  });

  it("drops a JWT app session ID when the backing session is inactive", async () => {
    const access = dataAccess({
      findActiveAppSessionByOpaqueId: vi.fn().mockResolvedValue(null),
    });
    const jwt = createAuthOptions(config, access).callbacks?.jwt;

    if (!jwt) {
      throw new Error("JWT callback was not configured.");
    }

    await expect(
      jwt({ token: { appSessionId: "revoked-session" } } as never),
    ).resolves.toEqual({});
  });

  it("revokes and audits the backing app session as a sign-out backstop", async () => {
    const appSession = {
      id: "opaque-session-id",
      householdId: "household-id",
      parentUserId: "parent-id",
      childProfileId: "child-id",
      mode: "CHILD" as const,
      version: 3,
      expiresAt: new Date("2026-08-28T08:00:00.000Z"),
      revokedAt: null,
      createdAt: new Date("2026-08-28T00:00:00.000Z"),
      updatedAt: new Date("2026-08-28T00:00:00.000Z"),
    };
    const access = dataAccess({
      findActiveAppSessionByOpaqueId: vi.fn().mockResolvedValue(appSession),
      revokeAppSession: vi.fn().mockResolvedValue({
        ...appSession,
        revokedAt: new Date("2026-08-28T01:00:00.000Z"),
        version: 4,
      }),
    });
    const signOut = createAuthOptions(config, access).events?.signOut;

    if (!signOut) {
      throw new Error("Sign-out event was not configured.");
    }

    await signOut({ token: { appSessionId: appSession.id } } as never);

    expect(access.revokeAppSession).toHaveBeenCalledWith(
      expect.anything(),
      appSession.householdId,
      appSession.id,
      appSession.version,
    );
    expect(access.insertAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "AUTH_SESSION_SIGNED_OUT",
        resourceType: "APP_SESSION",
        resourceId: appSession.id,
      }),
    );
  });

  it("only forwards the opaque session identifier to the Auth.js session", () => {
    const session = createAuthOptions(config, dataAccess()).callbacks?.session;

    if (!session) {
      throw new Error("Session callback was not configured.");
    }

    expect(
      session({
        session: {
          expires: "2026-08-28T08:00:00.000Z",
          user: { email: "parent@example.test", name: "Parent" },
        },
        token: {
          appSessionId: "opaque-session-id",
          householdId: "must-not-leak",
          mode: "PARENT",
        },
      } as never),
    ).toEqual({
      expires: "2026-08-28T08:00:00.000Z",
      appSessionId: "opaque-session-id",
    });
  });
});

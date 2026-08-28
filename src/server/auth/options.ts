import "server-only";

import type { AuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import {
  withDatabaseExecutor,
  withDatabaseTransaction,
} from "@/server/database";
import { getAuthRuntimeConfig, type AuthRuntimeConfig } from "@/server/auth/config";
import { logger } from "@/server/logger";
import {
  createAppSession,
  findActiveAppSessionByOpaqueId,
  findParentUserByAuthSubject,
  insertAuditEvent,
  revokeAppSession,
  type DatabaseExecutor,
} from "@/server/persistence/repository";
import type { ParentUser } from "@/server/persistence/types";

const APP_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export interface GooglePrincipal {
  authSubject: string;
  emailVerified?: boolean;
}

export interface AuthDataAccess {
  withExecutor<T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
  withTransaction<T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
  findParentUserByAuthSubject(
    executor: DatabaseExecutor,
    authSubject: string,
  ): Promise<ParentUser | null>;
  createAppSession(
    executor: DatabaseExecutor,
    input: {
      householdId: string;
      parentUserId: string;
      mode: "PARENT";
      expiresAt: Date;
    },
  ): ReturnType<typeof createAppSession>;
  findActiveAppSessionByOpaqueId(
    executor: DatabaseExecutor,
    sessionId: string,
  ): ReturnType<typeof findActiveAppSessionByOpaqueId>;
  revokeAppSession: typeof revokeAppSession;
  insertAuditEvent: typeof insertAuditEvent;
}

const defaultDataAccess: AuthDataAccess = {
  withExecutor: withDatabaseExecutor,
  withTransaction: withDatabaseTransaction,
  findParentUserByAuthSubject,
  createAppSession,
  findActiveAppSessionByOpaqueId,
  revokeAppSession,
  insertAuditEvent,
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function resolveGooglePrincipal(profile: Record<string, unknown>): GooglePrincipal | null {
  if (!isNonEmptyString(profile.sub) || profile.email_verified !== true) {
    return null;
  }

  return {
    authSubject: `google:${profile.sub}`,
    emailVerified: true,
  };
}

function resolveSignInSubject(
  config: AuthRuntimeConfig,
  account: { provider?: string } | null,
  profile?: Record<string, unknown>,
): string | null {
  if (account?.provider === "google") {
    return profile ? resolveGooglePrincipal(profile)?.authSubject ?? null : null;
  }

  if (account?.provider === "credentials" && config.devAuthEnabled) {
    return config.devParentAuthSubject ?? null;
  }

  return null;
}

async function findParentBySubject(
  dataAccess: AuthDataAccess,
  authSubject: string,
): Promise<ParentUser | null> {
  return dataAccess.withExecutor((executor) =>
    dataAccess.findParentUserByAuthSubject(executor, authSubject),
  );
}

async function revokeBackingAppSession(
  dataAccess: AuthDataAccess,
  appSessionId: string,
): Promise<void> {
  await dataAccess.withTransaction(async (executor) => {
    const session = await dataAccess.findActiveAppSessionByOpaqueId(
      executor,
      appSessionId,
    );

    if (!session) {
      return;
    }

    const revoked = await dataAccess.revokeAppSession(
      executor,
      session.householdId,
      session.id,
      session.version,
    );

    if (!revoked) {
      return;
    }

    await dataAccess.insertAuditEvent(executor, {
      householdId: session.householdId,
      actorParentUserId: session.parentUserId,
      action: "AUTH_SESSION_SIGNED_OUT",
      resourceType: "APP_SESSION",
      resourceId: session.id,
      requestId: null,
      outcome: "SUCCESS",
    });
  });
}

export function createAuthOptions(
  config: AuthRuntimeConfig,
  dataAccess: AuthDataAccess = defaultDataAccess,
): AuthOptions {
  const providers: AuthOptions["providers"] = [];

  if (config.google) {
    providers.push(
      Google({
        clientId: config.google.clientId,
        clientSecret: config.google.clientSecret,
        profile(profile) {
          const principal = resolveGooglePrincipal(profile);

          if (!principal) {
            throw new Error("Google identity could not be resolved.");
          }

          return { id: principal.authSubject };
        },
      }),
    );
  }

  if (config.devAuthEnabled) {
    providers.push(
      Credentials({
        name: "Local development",
        credentials: {},
        async authorize() {
          const authSubject = config.devParentAuthSubject;

          if (!authSubject) {
            return null;
          }

          const parent = await findParentBySubject(dataAccess, authSubject);
          return parent ? { id: parent.authSubject } : null;
        },
      }),
    );
  }

  return {
    secret: config.nextAuthSecret,
    providers,
    session: {
      strategy: "jwt",
      maxAge: APP_SESSION_MAX_AGE_SECONDS,
      updateAge: 0,
    },
    pages: {
      signIn: "/auth/sign-in",
      error: "/auth/error",
    },
    logger: {
      error(code) {
        logger.error("auth.nextauth.error", { code });
      },
      warn(code) {
        logger.warn("auth.nextauth.warn", { code });
      },
      debug(code) {
        logger.debug("auth.nextauth.debug", { code });
      },
    },
    events: {
      async signOut(message) {
        const appSessionId = message.token?.appSessionId;

        if (!isNonEmptyString(appSessionId)) {
          return;
        }

        try {
          await revokeBackingAppSession(dataAccess, appSessionId);
        } catch (error) {
          logger.error("auth.session.signout_revoke_failed", { error });
        }
      },
    },
    callbacks: {
      async signIn({ account, profile }) {
        const authSubject = resolveSignInSubject(
          config,
          account,
          profile as Record<string, unknown> | undefined,
        );

        if (!authSubject) {
          return false;
        }

        return (await findParentBySubject(dataAccess, authSubject)) !== null;
      },
      async jwt({ token, user, account, profile }) {
        if (!user) {
          if (!isNonEmptyString(token.appSessionId)) {
            return {};
          }

          const activeSession = await dataAccess.withExecutor((executor) =>
            dataAccess.findActiveAppSessionByOpaqueId(executor, token.appSessionId!),
          );

          return activeSession ? { appSessionId: activeSession.id } : {};
        }

        const authSubject = resolveSignInSubject(
          config,
          account,
          profile as Record<string, unknown> | undefined,
        );

        if (!authSubject) {
          return {};
        }

        const parent = await findParentBySubject(dataAccess, authSubject);

        if (!parent) {
          return {};
        }

        const appSession = await dataAccess.withExecutor((executor) =>
          dataAccess.createAppSession(executor, {
            householdId: parent.householdId,
            parentUserId: parent.id,
            mode: "PARENT",
            expiresAt: new Date(Date.now() + APP_SESSION_MAX_AGE_SECONDS * 1_000),
          }),
        );

        return { appSessionId: appSession.id };
      },
      session({ session, token }) {
        return {
          expires: session.expires,
          ...(isNonEmptyString(token.appSessionId)
            ? { appSessionId: token.appSessionId }
            : {}),
        };
      },
    },
  };
}

export function getAuthOptions(): AuthOptions {
  return createAuthOptions(getAuthRuntimeConfig());
}

export { APP_SESSION_MAX_AGE_SECONDS };

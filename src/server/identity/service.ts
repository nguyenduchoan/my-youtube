import "server-only";

import { randomUUID } from "node:crypto";

import { getAuthRuntimeConfig } from "@/server/auth/config";
import type {
  ChildRequestContext,
  ParentRequestContext,
} from "@/server/auth/request-context";
import { withDatabaseExecutor, withDatabaseTransaction } from "@/server/database";
import {
  finalizePinVerification,
  findActiveAppSessionById,
  findChildProfileById,
  findChildProfileForHousehold,
  findPinRateLimit,
  insertAuditEvent,
  releasePinVerification,
  reservePinVerification,
  revokeAppSession,
  updateAppSessionMode,
  updateChildPinVerifier,
  upsertPinRateLimit,
  type DatabaseExecutor,
} from "@/server/persistence/repository";
import type {
  AppSession,
  ChildProfile,
  PinRateLimit,
} from "@/server/persistence/types";
import {
  getPinAttemptStatus,
  recordFailedPinAttempt,
  recordSuccessfulPinAttempt,
  type PinAttemptState,
} from "@/server/security/pin-rate-limit";
import { hashPin, isValidPin, verifyPin } from "@/server/security/pin";

export type IdentityOperationResult = "success" | "invalid" | "cooldown" | "conflict";

export interface IdentityDataAccess {
  withExecutor<T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
  withTransaction<T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
  findActiveAppSessionById(
    executor: DatabaseExecutor,
    householdId: string,
    sessionId: string,
  ): Promise<AppSession | null>;
  findChildProfileById(
    executor: DatabaseExecutor,
    householdId: string,
    childProfileId: string,
  ): Promise<ChildProfile | null>;
  findChildProfileForHousehold(
    executor: DatabaseExecutor,
    householdId: string,
  ): Promise<ChildProfile | null>;
  findPinRateLimit(
    executor: DatabaseExecutor,
    householdId: string,
  ): Promise<PinRateLimit | null>;
  updateChildPinVerifier: typeof updateChildPinVerifier;
  updateAppSessionMode: typeof updateAppSessionMode;
  revokeAppSession: typeof revokeAppSession;
  reservePinVerification: typeof reservePinVerification;
  finalizePinVerification: typeof finalizePinVerification;
  releasePinVerification: typeof releasePinVerification;
  upsertPinRateLimit: typeof upsertPinRateLimit;
  insertAuditEvent: typeof insertAuditEvent;
}

export interface IdentityCrypto {
  hashPin(pin: string, pepper: string): Promise<string>;
  verifyPin(pin: string, verifier: string, pepper: string): Promise<boolean>;
}

export interface IdentityServiceDependencies {
  dataAccess?: IdentityDataAccess;
  crypto?: IdentityCrypto;
  getPepper?: () => string;
  now?: () => Date;
}

const defaultDataAccess: IdentityDataAccess = {
  withExecutor: withDatabaseExecutor,
  withTransaction: withDatabaseTransaction,
  findActiveAppSessionById,
  findChildProfileById,
  findChildProfileForHousehold,
  findPinRateLimit,
  updateChildPinVerifier,
  updateAppSessionMode,
  revokeAppSession,
  reservePinVerification,
  finalizePinVerification,
  releasePinVerification,
  upsertPinRateLimit,
  insertAuditEvent,
};

const PIN_VERIFICATION_LEASE_MS = 30 * 1000;

const defaultCrypto: IdentityCrypto = { hashPin, verifyPin };

interface OperationDependencies {
  dataAccess: IdentityDataAccess;
  crypto: IdentityCrypto;
  getPepper: () => string;
  now: () => Date;
}

function getDependencies(
  dependencies: IdentityServiceDependencies,
): OperationDependencies {
  return {
    dataAccess: dependencies.dataAccess ?? defaultDataAccess,
    crypto: dependencies.crypto ?? defaultCrypto,
    getPepper:
      dependencies.getPepper ?? (() => getAuthRuntimeConfig().pinPepper),
    now: dependencies.now ?? (() => new Date()),
  };
}

function matchesContext(
  session: AppSession,
  context: ParentRequestContext | ChildRequestContext,
  mode: "PARENT" | "CHILD",
): boolean {
  return (
    session.id === context.appSessionId &&
    session.householdId === context.householdId &&
    session.parentUserId === context.parentUserId &&
    session.mode === mode
  );
}

function toAttemptState(rateLimit: PinRateLimit | null): PinAttemptState {
  return {
    failedAttempts: rateLimit?.failedAttempts ?? 0,
    firstFailureAt: rateLimit?.windowStartedAt?.getTime() ?? null,
    cooldownUntil: rateLimit?.lockedUntil?.getTime() ?? null,
  };
}

async function writeAttemptState(
  dataAccess: IdentityDataAccess,
  executor: DatabaseExecutor,
  householdId: string,
  childProfileId: string,
  current: PinRateLimit | null,
  state: PinAttemptState,
): Promise<boolean> {
  const updated = await dataAccess.upsertPinRateLimit(executor, {
    householdId,
    childProfileId,
    expectedVersion: current?.version ?? null,
    failedAttempts: state.failedAttempts,
    windowStartedAt:
      state.firstFailureAt === null ? null : new Date(state.firstFailureAt),
    lockedUntil: state.cooldownUntil === null ? null : new Date(state.cooldownUntil),
  });

  return updated !== null;
}

async function writeAudit(
  dataAccess: IdentityDataAccess,
  executor: DatabaseExecutor,
  context: ParentRequestContext | ChildRequestContext,
  action: string,
  resourceType: string,
  resourceId: string,
  outcome: "SUCCESS" | "CONFLICT" | "DENIED",
  requestId: string | null,
): Promise<void> {
  await dataAccess.insertAuditEvent(executor, {
    householdId: context.householdId,
    actorParentUserId: context.parentUserId,
    action,
    resourceType,
    resourceId,
    requestId,
    outcome,
  });
}

class CasConflictError extends Error {}

async function retryOnce(
  work: () => Promise<IdentityOperationResult>,
): Promise<IdentityOperationResult> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await work();

      if (result !== "conflict") {
        return result;
      }
    } catch (error) {
      if (!(error instanceof CasConflictError)) {
        throw error;
      }
    }
  }

  return "conflict";
}

export async function setChildPin(
  context: ParentRequestContext,
  pin: string,
  requestId: string | null,
  dependencies: IdentityServiceDependencies = {},
): Promise<IdentityOperationResult> {
  if (!isValidPin(pin)) {
    return "invalid";
  }

  const resolved = getDependencies(dependencies);
  const verifier = await resolved.crypto.hashPin(pin, resolved.getPepper());

  return retryOnce(() =>
    resolved.dataAccess.withTransaction(async (executor) => {
      const session = await resolved.dataAccess.findActiveAppSessionById(
        executor,
        context.householdId,
        context.appSessionId,
      );

      if (!session || !matchesContext(session, context, "PARENT")) {
        return "invalid";
      }

      const child = await resolved.dataAccess.findChildProfileForHousehold(
        executor,
        context.householdId,
      );

      if (!child) {
        return "invalid";
      }

      const updated = await resolved.dataAccess.updateChildPinVerifier(executor, {
        householdId: context.householdId,
        childProfileId: child.id,
        expectedVersion: child.version,
        pinVerifier: verifier,
      });

      if (!updated) {
        return "conflict";
      }

      const rateLimit = await resolved.dataAccess.findPinRateLimit(
        executor,
        context.householdId,
      );
      const rateWritten = await writeAttemptState(
        resolved.dataAccess,
        executor,
        context.householdId,
        child.id,
        rateLimit,
        { failedAttempts: 0, firstFailureAt: null, cooldownUntil: null },
      );

      if (!rateWritten) {
        throw new CasConflictError();
      }

      await writeAudit(
        resolved.dataAccess,
        executor,
        context,
        "CHILD_PIN_SET",
        "CHILD_PROFILE",
        child.id,
        "SUCCESS",
        requestId,
      );

      return "success";
    }),
  );
}

export async function enterChildMode(
  context: ParentRequestContext,
  requestId: string | null,
  dependencies: IdentityServiceDependencies = {},
): Promise<IdentityOperationResult> {
  const resolved = getDependencies(dependencies);

  return retryOnce(() =>
    resolved.dataAccess.withTransaction(async (executor) => {
      const session = await resolved.dataAccess.findActiveAppSessionById(
        executor,
        context.householdId,
        context.appSessionId,
      );

      if (!session || !matchesContext(session, context, "PARENT")) {
        return "invalid";
      }

      const child = await resolved.dataAccess.findChildProfileForHousehold(
        executor,
        context.householdId,
      );

      if (!child?.pinVerifier) {
        return "invalid";
      }

      const updated = await resolved.dataAccess.updateAppSessionMode(executor, {
        householdId: context.householdId,
        sessionId: context.appSessionId,
        expectedVersion: session.version,
        mode: "CHILD",
        childProfileId: child.id,
      });

      if (!updated) {
        return "conflict";
      }

      await writeAudit(
        resolved.dataAccess,
        executor,
        context,
        "CHILD_MODE_ENTERED",
        "APP_SESSION",
        context.appSessionId,
        "SUCCESS",
        requestId,
      );

      return "success";
    }),
  );
}

interface ExitPinReservation {
  child: ChildProfile;
  rateLimit: PinRateLimit;
  reservationToken: string;
}

type ExitPinReservationResult =
  | { kind: "reserved"; reservation: ExitPinReservation }
  | { kind: "result"; result: IdentityOperationResult };

async function reserveExitPinVerification(
  resolved: OperationDependencies,
  context: ChildRequestContext,
  now: Date,
): Promise<ExitPinReservationResult> {
  return resolved.dataAccess.withTransaction(async (executor) => {
    const [session, child, rateLimit] = await Promise.all([
      resolved.dataAccess.findActiveAppSessionById(
        executor,
        context.householdId,
        context.appSessionId,
      ),
      resolved.dataAccess.findChildProfileById(
        executor,
        context.householdId,
        context.childProfileId,
      ),
      resolved.dataAccess.findPinRateLimit(executor, context.householdId),
    ]);

    if (
      !session ||
      !matchesContext(session, context, "CHILD") ||
      session.childProfileId !== context.childProfileId ||
      !child
    ) {
      return { kind: "result", result: "invalid" };
    }

    const attemptStatus = getPinAttemptStatus(
      toAttemptState(rateLimit),
      now.getTime(),
    );

    if (!attemptStatus.canAttempt) {
      return { kind: "result", result: "cooldown" };
    }

    if (
      rateLimit?.verificationToken &&
      rateLimit.verificationExpiresAt &&
      rateLimit.verificationExpiresAt.getTime() > now.getTime()
    ) {
      return { kind: "result", result: "cooldown" };
    }

    const reservationToken = randomUUID();
    const leaseExpiresAt = new Date(
      now.getTime() + PIN_VERIFICATION_LEASE_MS,
    );

    if (!Number.isFinite(leaseExpiresAt.getTime())) {
      throw new Error("PIN verification lease time is invalid.");
    }

    const reserved = await resolved.dataAccess.reservePinVerification(executor, {
      householdId: context.householdId,
      childProfileId: child.id,
      expectedVersion: rateLimit?.version ?? null,
      reservationToken,
      now,
      leaseExpiresAt,
    });

    return reserved
      ? {
          kind: "reserved",
          reservation: { child, rateLimit: reserved, reservationToken },
        }
      : { kind: "result", result: "conflict" };
  });
}

async function releaseExitPinVerification(
  resolved: OperationDependencies,
  context: ChildRequestContext,
  reservation: ExitPinReservation,
): Promise<void> {
  await resolved.dataAccess.withTransaction(async (executor) => {
    await resolved.dataAccess.releasePinVerification(executor, {
      householdId: context.householdId,
      childProfileId: context.childProfileId,
      expectedVersion: reservation.rateLimit.version,
      reservationToken: reservation.reservationToken,
    });
  });
}

export async function exitChildMode(
  context: ChildRequestContext,
  pin: string,
  requestId: string | null,
  dependencies: IdentityServiceDependencies = {},
): Promise<IdentityOperationResult> {
  const resolved = getDependencies(dependencies);

  if (!isValidPin(pin)) {
    return "invalid";
  }

  const now = resolved.now();

    if (!Number.isFinite(now.getTime())) {
      throw new Error("Service clock returned an invalid time.");
    }

    const reservationResult = await reserveExitPinVerification(
      resolved,
      context,
      now,
    );

    if (reservationResult.kind === "result") {
      return reservationResult.result;
    }

    const { reservation } = reservationResult;
    let verified: boolean;

    try {
      verified = reservation.child.pinVerifier
        ? await resolved.crypto.verifyPin(
            pin,
            reservation.child.pinVerifier,
            resolved.getPepper(),
          )
        : false;
    } catch (error) {
      await releaseExitPinVerification(resolved, context, reservation);
      throw error;
    }

    return resolved.dataAccess.withTransaction(async (executor) => {
      const [session, child, rateLimit] = await Promise.all([
        resolved.dataAccess.findActiveAppSessionById(
          executor,
          context.householdId,
          context.appSessionId,
        ),
        resolved.dataAccess.findChildProfileById(
          executor,
          context.householdId,
          context.childProfileId,
        ),
        resolved.dataAccess.findPinRateLimit(executor, context.householdId),
      ]);

      const ownsReservation =
        rateLimit !== null &&
        rateLimit.version === reservation.rateLimit.version &&
        rateLimit.verificationToken === reservation.reservationToken;

      if (
        !session ||
        !matchesContext(session, context, "CHILD") ||
        session.childProfileId !== context.childProfileId ||
        !child ||
        child.version !== reservation.child.version ||
        !ownsReservation
      ) {
        if (ownsReservation && rateLimit) {
          await resolved.dataAccess.releasePinVerification(executor, {
            householdId: context.householdId,
            childProfileId: context.childProfileId,
            expectedVersion: rateLimit.version,
            reservationToken: reservation.reservationToken,
          });
        }

        return "conflict";
      }

      const currentStatus = getPinAttemptStatus(
        toAttemptState(rateLimit),
        now.getTime(),
      );

      if (!currentStatus.canAttempt) {
        return "cooldown";
      }

      if (!verified) {
        const failed = recordFailedPinAttempt(
          toAttemptState(rateLimit),
          now.getTime(),
        );
        const finalized = await resolved.dataAccess.finalizePinVerification(
          executor,
          {
            householdId: context.householdId,
            childProfileId: child.id,
            expectedVersion: rateLimit.version,
            reservationToken: reservation.reservationToken,
            failedAttempts: failed.state.failedAttempts,
            windowStartedAt:
              failed.state.firstFailureAt === null
                ? null
                : new Date(failed.state.firstFailureAt),
            lockedUntil:
              failed.state.cooldownUntil === null
                ? null
                : new Date(failed.state.cooldownUntil),
          },
        );

        if (!finalized) {
          return "conflict";
        }

        await writeAudit(
          resolved.dataAccess,
          executor,
          context,
          "CHILD_MODE_EXIT_DENIED",
          "APP_SESSION",
          context.appSessionId,
          "DENIED",
          requestId,
        );

        return failed.canAttempt ? "invalid" : "cooldown";
      }

      const updatedSession = await resolved.dataAccess.updateAppSessionMode(executor, {
        householdId: context.householdId,
        sessionId: context.appSessionId,
        expectedVersion: session.version,
        mode: "PARENT",
      });

      if (!updatedSession) {
        await resolved.dataAccess.releasePinVerification(executor, {
          householdId: context.householdId,
          childProfileId: child.id,
          expectedVersion: rateLimit.version,
          reservationToken: reservation.reservationToken,
        });
        return "conflict";
      }

      const successful = recordSuccessfulPinAttempt(
        toAttemptState(rateLimit),
        now.getTime(),
      );
      const finalized = await resolved.dataAccess.finalizePinVerification(
        executor,
        {
          householdId: context.householdId,
          childProfileId: child.id,
          expectedVersion: rateLimit.version,
          reservationToken: reservation.reservationToken,
          failedAttempts: successful.state.failedAttempts,
          windowStartedAt: null,
          lockedUntil: null,
        },
      );

      if (!finalized) {
        throw new CasConflictError();
      }

      await writeAudit(
        resolved.dataAccess,
        executor,
        context,
        "CHILD_MODE_EXITED",
        "APP_SESSION",
        context.appSessionId,
        "SUCCESS",
        requestId,
      );

      return "success";
    });
}

export async function revokeCurrentSession(
  context: ParentRequestContext | ChildRequestContext,
  requestId: string | null,
  dependencies: IdentityServiceDependencies = {},
): Promise<IdentityOperationResult> {
  const resolved = getDependencies(dependencies);

  return retryOnce(() =>
    resolved.dataAccess.withTransaction(async (executor) => {
      const session = await resolved.dataAccess.findActiveAppSessionById(
        executor,
        context.householdId,
        context.appSessionId,
      );

      if (
        !session ||
        !matchesContext(
          session,
          context,
          context.kind === "parent" ? "PARENT" : "CHILD",
        ) ||
        (context.kind === "child" &&
          session.childProfileId !== context.childProfileId)
      ) {
        return "invalid";
      }

      const revoked = await resolved.dataAccess.revokeAppSession(
        executor,
        context.householdId,
        context.appSessionId,
        session.version,
      );

      if (!revoked) {
        return "conflict";
      }

      await writeAudit(
        resolved.dataAccess,
        executor,
        context,
        "APP_SESSION_REVOKED",
        "APP_SESSION",
        context.appSessionId,
        "SUCCESS",
        requestId,
      );

      return "success";
    }),
  );
}

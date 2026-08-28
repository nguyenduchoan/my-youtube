import "server-only";

export type AppSessionMode = "PARENT" | "CHILD";

export interface AppSession {
  id: string;
  householdId: string;
  parentPrincipalId: string;
  childProfileId: string | null;
  mode: AppSessionMode;
  expiresAt: Date;
  revokedAt: Date | null;
}

export type ParentAppSession = AppSession & { mode: "PARENT" };
export type ChildAppSession = AppSession & { mode: "CHILD" };

export type SessionAuthorizationFailure = "inactive" | "mode";

export type SessionAuthorization<T extends AppSession> =
  | { authorized: true; session: T }
  | { authorized: false; reason: SessionAuthorizationFailure };

export interface ChildModeTarget {
  householdId: string;
  childProfileId: string;
}

export type SessionTransitionIntent =
  | { type: "ENTER_CHILD_MODE"; child: ChildModeTarget }
  | { type: "EXIT_CHILD_MODE"; pinVerified: boolean };

export type SessionTransitionAuthorization =
  | { authorized: true; targetMode: AppSessionMode }
  | { authorized: false; reason: "inactive" | "invalid-transition" };

function hasIdentifier(value: string): boolean {
  return value.length > 0;
}

function isParentMode(session: AppSession): session is ParentAppSession {
  return session.mode === "PARENT";
}

function isChildMode(session: AppSession): session is ChildAppSession {
  return session.mode === "CHILD";
}

export function isActiveAppSession(session: AppSession, now: Date): boolean {
  const expiresAt = session.expiresAt.getTime();

  return (
    hasIdentifier(session.id) &&
    hasIdentifier(session.householdId) &&
    hasIdentifier(session.parentPrincipalId) &&
    Number.isFinite(expiresAt) &&
    session.revokedAt === null &&
    expiresAt > now.getTime()
  );
}

export function isSessionAuthorizedForHousehold(
  session: AppSession,
  resourceHouseholdId: string,
  now: Date,
): boolean {
  return (
    hasIdentifier(resourceHouseholdId) &&
    isActiveAppSession(session, now) &&
    session.householdId === resourceHouseholdId
  );
}

export function authorizeParentSession(
  session: AppSession,
  now: Date,
): SessionAuthorization<ParentAppSession> {
  if (!isActiveAppSession(session, now)) {
    return { authorized: false, reason: "inactive" };
  }

  if (!isParentMode(session)) {
    return { authorized: false, reason: "mode" };
  }

  return { authorized: true, session };
}

export function authorizeChildSession(
  session: AppSession,
  now: Date,
): SessionAuthorization<ChildAppSession> {
  if (!isActiveAppSession(session, now)) {
    return { authorized: false, reason: "inactive" };
  }

  if (!isChildMode(session) || !hasIdentifier(session.childProfileId ?? "")) {
    return { authorized: false, reason: "mode" };
  }

  return { authorized: true, session };
}

export function authorizeSessionTransition(
  session: AppSession,
  intent: SessionTransitionIntent,
  now: Date,
): SessionTransitionAuthorization {
  if (!isActiveAppSession(session, now)) {
    return { authorized: false, reason: "inactive" };
  }

  if (session.mode === "PARENT" && intent.type === "ENTER_CHILD_MODE") {
    return hasIdentifier(intent.child.childProfileId) &&
      intent.child.householdId === session.householdId
      ? { authorized: true, targetMode: "CHILD" }
      : { authorized: false, reason: "invalid-transition" };
  }

  if (
    session.mode === "CHILD" &&
    intent.type === "EXIT_CHILD_MODE" &&
    intent.pinVerified
  ) {
    return { authorized: true, targetMode: "PARENT" };
  }

  return { authorized: false, reason: "invalid-transition" };
}

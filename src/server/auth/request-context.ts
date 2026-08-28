import "server-only";

import { getServerSession } from "next-auth";

import { getAuthOptions } from "@/server/auth/options";
import { withDatabaseExecutor } from "@/server/database";
import {
  findActiveAppSessionByOpaqueId,
  type DatabaseExecutor,
} from "@/server/persistence/repository";
import type { AppSession } from "@/server/persistence/types";

export interface ParentRequestContext {
  kind: "parent";
  appSessionId: string;
  householdId: string;
  parentUserId: string;
  sessionVersion: number;
}

export interface ChildRequestContext {
  kind: "child";
  appSessionId: string;
  householdId: string;
  parentUserId: string;
  childProfileId: string;
  sessionVersion: number;
}

export type RequestContext = ParentRequestContext | ChildRequestContext;

export interface RequestContextDependencies {
  getSession(): Promise<{ appSessionId?: string } | null>;
  withExecutor<T>(work: (executor: DatabaseExecutor) => Promise<T>): Promise<T>;
  findActiveAppSessionByOpaqueId(
    executor: DatabaseExecutor,
    appSessionId: string,
  ): Promise<AppSession | null>;
}

const defaultDependencies: RequestContextDependencies = {
  getSession: () => getServerSession(getAuthOptions()),
  withExecutor: withDatabaseExecutor,
  findActiveAppSessionByOpaqueId,
};

function isOpaqueSessionId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512;
}

function toRequestContext(session: AppSession): RequestContext | null {
  if (session.mode === "PARENT" && session.childProfileId === null) {
    return {
      kind: "parent",
      appSessionId: session.id,
      householdId: session.householdId,
      parentUserId: session.parentUserId,
      sessionVersion: session.version,
    };
  }

  if (session.mode === "CHILD" && session.childProfileId) {
    return {
      kind: "child",
      appSessionId: session.id,
      householdId: session.householdId,
      parentUserId: session.parentUserId,
      childProfileId: session.childProfileId,
      sessionVersion: session.version,
    };
  }

  return null;
}

export async function resolveRequestContext(
  dependencies: RequestContextDependencies = defaultDependencies,
): Promise<RequestContext | null> {
  const session = await dependencies.getSession();
  const appSessionId = session?.appSessionId;

  if (!isOpaqueSessionId(appSessionId)) {
    return null;
  }

  const appSession = await dependencies.withExecutor((executor) =>
    dependencies.findActiveAppSessionByOpaqueId(executor, appSessionId),
  );

  return appSession ? toRequestContext(appSession) : null;
}

export function isParentRequestContext(
  context: RequestContext | null,
): context is ParentRequestContext {
  return context?.kind === "parent";
}

export function isChildRequestContext(
  context: RequestContext | null,
): context is ChildRequestContext {
  return context?.kind === "child";
}

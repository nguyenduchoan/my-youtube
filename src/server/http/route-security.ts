import "server-only";

import { NextResponse } from "next/server";

import { getAuthRuntimeConfig } from "@/server/auth/config";
import {
  isChildRequestContext,
  isParentRequestContext,
  resolveRequestContext,
  type ChildRequestContext,
  type ParentRequestContext,
} from "@/server/auth/request-context";
import { validateCsrfRequest } from "@/server/security/csrf";

export type ProtectedRequestContext = ParentRequestContext | ChildRequestContext;

export type ProtectedRequestResult =
  | { context: ProtectedRequestContext }
  | { response: NextResponse };

export async function requireProtectedRequest(
  request: Request,
  mode: "parent" | "child" | "any",
): Promise<ProtectedRequestResult> {
  const context = await resolveRequestContext();

  if (!context) {
    return { response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) };
  }

  if (
    (mode === "parent" && !isParentRequestContext(context)) ||
    (mode === "child" && !isChildRequestContext(context))
  ) {
    return { response: NextResponse.json({ error: "Forbidden." }, { status: 403 }) };
  }

  const config = getAuthRuntimeConfig();
  const csrf = validateCsrfRequest(request, {
    appOrigin: config.appOrigin,
    appSessionId: context.appSessionId,
    csrfSecret: config.csrfSecret,
  });

  if (!csrf.valid) {
    return { response: NextResponse.json({ error: "Forbidden." }, { status: 403 }) };
  }

  return { context };
}

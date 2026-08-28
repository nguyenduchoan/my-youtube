import { NextResponse } from "next/server";

import { getAuthRuntimeConfig } from "@/server/auth/config";
import { resolveRequestContext } from "@/server/auth/request-context";
import {
  createCsrfToken,
  getCsrfCookieOptions,
} from "@/server/security/csrf";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const context = await resolveRequestContext();

  if (!context) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const config = getAuthRuntimeConfig();
  const token = createCsrfToken(context.appSessionId, config.csrfSecret);
  const cookie = getCsrfCookieOptions(config.appOrigin);
  const response = NextResponse.json({ csrfToken: token });

  response.cookies.set({
    name: cookie.name,
    value: token,
    httpOnly: false,
    sameSite: "lax",
    secure: cookie.secure,
    path: "/",
  });

  return response;
}

import { NextResponse } from "next/server";

import { parseEmptyJson } from "@/server/http/json";
import { requireProtectedRequest } from "@/server/http/route-security";
import { revokeCurrentSession } from "@/server/identity/service";
import { getRequestId } from "@/server/request-id";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const guarded = await requireProtectedRequest(request, "any");

  if ("response" in guarded) {
    return guarded.response;
  }

  if (!(await parseEmptyJson(request))) {
    return NextResponse.json({ error: "Request could not be completed." }, { status: 400 });
  }

  const result = await revokeCurrentSession(
    guarded.context,
    getRequestId(request.headers),
  );

  if (result === "success") {
    return NextResponse.json({ status: "ok" });
  }

  return NextResponse.json(
    { error: "Request could not be completed." },
    { status: result === "conflict" ? 409 : 403 },
  );
}

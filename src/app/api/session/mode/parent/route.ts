import { NextResponse } from "next/server";

import { parsePinJson } from "@/server/http/json";
import { requireProtectedRequest } from "@/server/http/route-security";
import { exitChildMode } from "@/server/identity/service";
import { getRequestId } from "@/server/request-id";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const guarded = await requireProtectedRequest(request, "child");

  if ("response" in guarded) {
    return guarded.response;
  }

  const pin = await parsePinJson(request);

  if (guarded.context.kind !== "child" || !pin) {
    return NextResponse.json({ error: "Request could not be completed." }, { status: 400 });
  }

  const result = await exitChildMode(
    guarded.context,
    pin,
    getRequestId(request.headers),
  );

  if (result === "success") {
    return NextResponse.json({ status: "ok" });
  }

  return NextResponse.json(
    { error: "Request could not be completed." },
    { status: result === "cooldown" ? 429 : result === "conflict" ? 409 : 403 },
  );
}

import { NextResponse } from "next/server";

import { parsePinJson } from "@/server/http/json";
import { requireProtectedRequest } from "@/server/http/route-security";
import { setChildPin } from "@/server/identity/service";
import { getRequestId } from "@/server/request-id";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const guarded = await requireProtectedRequest(request, "parent");

  if ("response" in guarded) {
    return guarded.response;
  }

  const pin = await parsePinJson(request);

  if (guarded.context.kind !== "parent" || !pin) {
    return NextResponse.json({ error: "Request could not be completed." }, { status: 400 });
  }

  const result = await setChildPin(
    guarded.context,
    pin,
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

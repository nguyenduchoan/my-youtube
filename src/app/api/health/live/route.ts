import { NextResponse } from "next/server";

import { logger } from "@/server/logger";
import { getRequestId } from "@/server/request-id";

export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  const requestId = getRequestId(request.headers);
  logger.info("health.live", { requestId });

  return NextResponse.json(
    { status: "ok" },
    {
      headers: {
        "x-request-id": requestId,
      },
    },
  );
}

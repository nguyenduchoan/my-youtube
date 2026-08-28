import { NextResponse } from "next/server";

import { checkDatabaseReadiness } from "@/server/database";
import { logger } from "@/server/logger";
import { getRequestId } from "@/server/request-id";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const requestId = getRequestId(request.headers);

  try {
    await checkDatabaseReadiness();
    logger.info("health.ready", { requestId, status: "ready" });

    return NextResponse.json(
      { status: "ready" },
      {
        headers: {
          "x-request-id": requestId,
        },
      },
    );
  } catch (error) {
    logger.warn("health.ready", { requestId, status: "not_ready", error });

    return NextResponse.json(
      { status: "not_ready" },
      {
        status: 503,
        headers: {
          "x-request-id": requestId,
        },
      },
    );
  }
}

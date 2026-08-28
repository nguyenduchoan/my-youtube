import { NextResponse } from "next/server";

import { MAX_EXPECTED_REVIEW_VERSION } from "@/modules/review/types";
import { requireProtectedRequest } from "@/server/http/route-security";
import { logger } from "@/server/logger";
import { getRequestId } from "@/server/request-id";
import { createReviewServiceForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

const idempotencyKeyPattern = /^[A-Za-z0-9_-]{1,128}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteParams = Readonly<{ sourceVideoId: string }>;

function responseWithRequestId(
  request: Request,
  status: number,
  body: Record<string, string | number | boolean>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "x-request-id": getRequestId(request.headers) },
  });
}

function guardedResponse(request: Request, response: NextResponse): NextResponse {
  const headers = new Headers(response.headers);
  headers.set("x-request-id", getRequestId(request.headers));
  return new NextResponse(response.body, { status: response.status, headers });
}

async function parseRevokeRequest(
  request: Request,
): Promise<{ expectedVersion: number; reason: string } | null> {
  try {
    const body: unknown = await request.json();

    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 2 ||
      !("expectedVersion" in body) ||
      !("reason" in body) ||
      typeof body.expectedVersion !== "number" ||
      !Number.isSafeInteger(body.expectedVersion) ||
      body.expectedVersion < 0 ||
      body.expectedVersion > MAX_EXPECTED_REVIEW_VERSION ||
      typeof body.reason !== "string"
    ) {
      return null;
    }

    const reason = body.reason.trim();

    if (reason.length === 0 || reason.length > 200) {
      return null;
    }

    return { expectedVersion: body.expectedVersion, reason };
  } catch {
    return null;
  }
}

function resultCode(body: Record<string, unknown>): string {
  return typeof body.code === "string" ? body.code : "REQUEST_UNAVAILABLE";
}

export async function POST(
  request: Request,
  { params }: Readonly<{ params: Promise<RouteParams> }>,
): Promise<NextResponse> {
  const guarded = await requireProtectedRequest(request, "parent");

  if ("response" in guarded) {
    return guardedResponse(request, guarded.response);
  }

  const { sourceVideoId } = await params;
  const body = await parseRevokeRequest(request);
  const idempotencyKey = request.headers.get("idempotency-key");

  if (
    !uuidPattern.test(sourceVideoId) ||
    !body ||
    !idempotencyKey ||
    !idempotencyKeyPattern.test(idempotencyKey)
  ) {
    return responseWithRequestId(request, 400, { code: "INVALID_REQUEST" });
  }

  try {
    const result = await createReviewServiceForRequest().execute({
      householdId: guarded.context.householdId,
      parentUserId: guarded.context.parentUserId,
      sourceVideoId,
      action: "REVOKE",
      expectedVersion: body.expectedVersion,
      reason: body.reason,
      idempotencyKey,
      requestId: getRequestId(request.headers),
    });

    if (result.status === 200) {
      return responseWithRequestId(request, 200, { outcome: "REVOKED" });
    }

    if (result.status === 400 || result.status === 404 || result.status === 409) {
      return responseWithRequestId(request, result.status, { code: resultCode(result.body) });
    }
  } catch (error) {
    logger.error("parent.video_revoke.failed", {
      requestId: getRequestId(request.headers),
      error,
    });
  }

  return responseWithRequestId(request, 503, { code: "REQUEST_UNAVAILABLE" });
}

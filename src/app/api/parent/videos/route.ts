import { NextResponse } from "next/server";

import { requireProtectedRequest } from "@/server/http/route-security";
import { getRequestId } from "@/server/request-id";
import { logger } from "@/server/logger";
import { createAddVideoServiceForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

const idempotencyKeyPattern = /^[A-Za-z0-9_-]{1,128}$/;

function responseWithRequestId(
  request: Request,
  status: number,
  body: Record<string, string | boolean>,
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

async function parseInput(request: Request): Promise<string | null> {
  try {
    const body: unknown = await request.json();

    if (
      body === null ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !("input" in body) ||
      typeof body.input !== "string" ||
      body.input.length === 0 ||
      body.input.length > 2048
    ) {
      return null;
    }

    return body.input;
  } catch {
    return null;
  }
}

function sourceVideoIdFrom(body: Record<string, unknown>): string | null {
  return typeof body.sourceVideoId === "string" ? body.sourceVideoId : null;
}

function intakeOutcomeFrom(body: Record<string, unknown>): string | null {
  return body.outcome === "PENDING" ||
    body.outcome === "APPROVED" ||
    body.outcome === "REJECTED" ||
    body.outcome === "REVOKED"
    ? body.outcome
    : null;
}

export async function POST(request: Request): Promise<NextResponse> {
  const guarded = await requireProtectedRequest(request, "parent");

  if ("response" in guarded) {
    return guardedResponse(request, guarded.response);
  }

  const input = await parseInput(request);
  const idempotencyKey = request.headers.get("idempotency-key");

  if (!input || !idempotencyKey || !idempotencyKeyPattern.test(idempotencyKey)) {
    return responseWithRequestId(request, 400, { code: "INVALID_REQUEST" });
  }

  try {
    const service = await createAddVideoServiceForRequest();
    const result = await service.execute({
      householdId: guarded.context.householdId,
      parentUserId: guarded.context.parentUserId,
      rawVideoInput: input,
      idempotencyKey,
      requestId: getRequestId(request.headers),
    });

    if (result.status === 201 || result.status === 200) {
      const sourceVideoId = sourceVideoIdFrom(result.body);
      const outcome = intakeOutcomeFrom(result.body);

      if (sourceVideoId && outcome) {
        return responseWithRequestId(request, result.status, {
          outcome,
          sourceVideoId,
          ...(typeof result.body.created === "boolean"
            ? { created: result.body.created }
            : {}),
          ...(result.body.replayed === true ? { replayed: true } : {}),
        });
      }
    }

    if (
      result.status === 400 ||
      result.status === 409 ||
      result.status === 422 ||
      result.status === 503
    ) {
      const code = typeof result.body.code === "string"
        ? result.body.code
        : "REQUEST_UNAVAILABLE";
      return responseWithRequestId(request, result.status, { code });
    }
  } catch (error) {
    logger.error("parent.video_intake.failed", {
      requestId: getRequestId(request.headers),
      error,
    });
  }

  return responseWithRequestId(request, 503, { code: "METADATA_UNAVAILABLE" });
}

import "server-only";

import { randomUUID } from "node:crypto";

const REQUEST_ID_HEADER = "x-request-id";
const requestIdPattern = /^[A-Za-z0-9_-]{16,128}$/;

export function getRequestId(headers: Headers): string {
  const requestId = headers.get(REQUEST_ID_HEADER);

  if (requestId && requestIdPattern.test(requestId)) {
    return requestId;
  }

  return randomUUID();
}

export function withRequestId(headers: Headers): Headers {
  const responseHeaders = new Headers();
  responseHeaders.set(REQUEST_ID_HEADER, getRequestId(headers));
  return responseHeaders;
}

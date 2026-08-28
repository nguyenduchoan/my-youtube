import NextAuth from "next-auth";
import type { NextRequest } from "next/server";

import { getAuthOptions } from "@/server/auth/options";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ nextauth: string[] }>;
}

function createHandler() {
  return NextAuth(getAuthOptions());
}

export async function GET(request: NextRequest, context: RouteContext) {
  return createHandler()(request, context);
}

export async function POST(request: NextRequest, context: RouteContext) {
  return createHandler()(request, context);
}

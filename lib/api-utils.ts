import { NextResponse } from "next/server";
import { APIResponse } from "./db-schemas";

export function createSuccessResponse<T>(
  data: T,
  sessionId?: string,
  status = 200
): NextResponse {
  const response: APIResponse<T> = {
    success: true,
    data,
  };

  if (sessionId) {
    response.sessionId = sessionId;
  }

  return NextResponse.json(response, { status });
}

export function createErrorResponse(
  error: string,
  status = 400
): NextResponse {
  const response: APIResponse = {
    success: false,
    error,
  };

  return NextResponse.json(response, { status });
}

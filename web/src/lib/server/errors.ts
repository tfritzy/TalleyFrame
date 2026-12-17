import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: Record<string, unknown>) => new ApiError(400, "bad_request", message, details);
export const unauthorized = (message = "Sign in to continue.") => new ApiError(401, "unauthorized", message);
export const forbidden = (message = "You don't have access to this.") => new ApiError(403, "forbidden", message);
export const notFound = (message = "We couldn't find that.") => new ApiError(404, "not_found", message);
export const conflict = (message: string, details?: Record<string, unknown>) => new ApiError(409, "conflict", message, details);
export const tooMany = (message = "Too many requests. Wait a minute and try again.") => new ApiError(429, "rate_limited", message);
export const paymentRequired = (message: string, details?: Record<string, unknown>) =>
  new ApiError(402, "payment_required", message, details);

export const errorResponse = (error: unknown): NextResponse => {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { code: error.code, message: error.message, ...error.details } }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const where = first?.path.length ? `${first.path.join(".")}: ` : "";
    return NextResponse.json(
      { error: { code: "invalid_request", message: `${where}${first?.message ?? "Invalid request"}` } },
      { status: 400 },
    );
  }
  console.error(error);
  return NextResponse.json(
    { error: { code: "server_error", message: "Something went wrong on our side. Please try again." } },
    { status: 500 },
  );
};

export const handle =
  <A extends unknown[]>(fn: (...args: A) => Promise<Response>) =>
  async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };

export const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json();
  } catch {
    throw badRequest("The request body must be JSON.");
  }
};

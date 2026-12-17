export class RequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const api = async <T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> => {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      headers: json === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: json === undefined ? rest.body : JSON.stringify(json),
      credentials: "same-origin",
    });
  } catch {
    throw new RequestError(0, "network", "We couldn't reach Tallyframe. Check your connection and try again.");
  }
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const err =
      data && typeof data === "object" && "error" in data && data.error && typeof data.error === "object"
        ? (data.error as Record<string, unknown>)
        : {};
    const message = typeof err.message === "string" ? err.message : "Something went wrong. Please try again.";
    const code = typeof err.code === "string" ? err.code : "error";
    throw new RequestError(response.status, code, message, err);
  }
  return data as T;
};

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

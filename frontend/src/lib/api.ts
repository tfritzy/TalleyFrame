export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const detailMessage = (body: unknown, fallback: string): string => {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown };
      if (typeof first.msg === "string") return first.msg;
    }
  }
  return fallback;
};

export const api = async <T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> => {
  const headers = new Headers(init.headers);
  headers.set("X-Requested-With", "tallyframe");
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const response = await fetch(path, { ...init, headers, body, credentials: "same-origin" });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!response.ok) {
    throw new ApiError(response.status, detailMessage(parsed, `Something went wrong (${response.status}).`));
  }
  return parsed as T;
};

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong.";

export interface SignedUpload {
  upload_id: string;
  upload_token?: string | null;
  url: string;
  headers: Record<string, string>;
}

export const putFile = (signed: SignedUpload, file: File, onProgress: (fraction: number) => void): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", signed.url);
    for (const [name, value] of Object.entries(signed.headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new ApiError(request.status, "The upload didn't go through. Please try again."));
    };
    request.onerror = () => reject(new ApiError(0, "The upload was interrupted. Please check your connection."));
    request.send(file);
  });

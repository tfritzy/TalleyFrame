import type {
  Account,
  ApiKey,
  CountSettings,
  Job,
  PublicConfig,
  Quote,
  Region,
  Upload,
  User,
} from "./types";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const BASE = "/api/v1";

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  accessKey?: string | null;
  signal?: AbortSignal;
}

const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
  const headers: Record<string, string> = { "X-Requested-With": "tallyframe" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.accessKey) headers["X-Access-Key"] = options.accessKey;
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("We couldn't reach Tallyframe. Check your connection and try again.", 0);
  }
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : "Something went wrong. Please try again.";
    throw new ApiError(message, response.status);
  }
  return data as T;
};

export interface QuoteRequest {
  upload_id?: string;
  stream_url?: string;
  stream_minutes?: number;
  settings: CountSettings;
}

export const api = {
  config: () => request<PublicConfig>("/config"),
  catalog: (model: "everyday" | "broad") => request<{ labels: string[] }>(`/catalog/${model}`),
  me: () => request<{ user: User | null }>("/me"),
  login: (email: string, next?: string) => request<{ ok: true }>("/auth/login", { method: "POST", body: { email, next } }),
  verify: (token: string) => request<{ next: string; user: User }>("/auth/verify", { method: "POST", body: { token } }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST", body: {} }),
  account: () => request<Account>("/account"),
  deleteAccount: () => request<{ ok: true }>("/account", { method: "DELETE" }),
  apiKeys: () => request<{ keys: ApiKey[] }>("/api-keys"),
  createApiKey: (name: string) => request<{ key: string; api_key: ApiKey }>("/api-keys", { method: "POST", body: { name } }),
  revokeApiKey: (id: string) => request<{ ok: true }>(`/api-keys/${id}`, { method: "DELETE" }),
  subscribe: (plan: string) => request<{ url: string }>("/billing/subscribe", { method: "POST", body: { plan } }),
  portal: () => request<{ url: string }>("/billing/portal", { method: "POST", body: {} }),
  buyMinutes: (packId: string) => request<{ url: string }>("/billing/minutes", { method: "POST", body: { pack_id: packId } }),
  createUpload: (file: File) =>
    request<{ id: string; upload_url: string; headers: Record<string, string> }>("/uploads", {
      method: "POST",
      body: { filename: file.name, size_bytes: file.size, content_type: file.type || "video/mp4" },
    }),
  completeUpload: (id: string) => request<Upload>(`/uploads/${id}/complete`, { method: "POST", body: {} }),
  quote: (body: QuoteRequest, signal?: AbortSignal) => request<Quote>("/quote", { method: "POST", body, signal }),
  createJob: (body: QuoteRequest & { name?: string }) => request<{ job: Job }>("/jobs", { method: "POST", body }),
  checkoutVideo: (body: QuoteRequest & { email: string }) =>
    request<{ job_id: string; access_key: string; checkout_url: string }>("/checkout/video", { method: "POST", body }),
  jobs: () => request<{ jobs: Job[] }>("/jobs"),
  job: (id: string, accessKey: string | null) => request<{ job: Job }>(`/jobs/${id}`, { accessKey }),
  saveRegions: (id: string, regions: Region[], accessKey: string | null) =>
    request<{ regions: Region[] }>(`/jobs/${id}/regions`, { method: "PUT", body: { regions }, accessKey }),
  deleteJob: (id: string) => request<{ ok: true }>(`/jobs/${id}`, { method: "DELETE" }),
};

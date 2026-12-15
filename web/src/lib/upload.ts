import { api, ApiError } from "../api/client";
import type { Upload } from "../api/types";

export interface UploadHandle {
  promise: Promise<Upload>;
  cancel: () => void;
}

export const VIDEO_ACCEPT = "video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi";

const put = (url: string, file: File, headers: Record<string, string>, onProgress: (fraction: number) => void, xhr: XMLHttpRequest) =>
  new Promise<void>((resolve, reject) => {
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError("The upload failed. Try again.", xhr.status)));
    xhr.onerror = () => reject(new ApiError("The upload stopped. Check your connection and try again.", 0));
    xhr.onabort = () => reject(new DOMException("Upload canceled", "AbortError"));
    xhr.send(file);
  });

export const uploadVideo = (file: File, onProgress: (fraction: number) => void): UploadHandle => {
  const xhr = new XMLHttpRequest();
  let canceled = false;
  const promise = (async () => {
    const created = await api.createUpload(file);
    if (canceled) throw new DOMException("Upload canceled", "AbortError");
    await put(created.upload_url, file, created.headers, onProgress, xhr);
    onProgress(1);
    return api.completeUpload(created.id);
  })();
  return {
    promise,
    cancel: () => {
      canceled = true;
      xhr.abort();
    },
  };
};

const PENDING_KEY = "tallyframe.pending";

export interface PendingCount {
  uploadId: string;
  filename: string;
  savedAt: number;
}

export const savePending = (pending: PendingCount): void => {
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
};

export const loadPending = (): PendingCount | null => {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as PendingCount;
    if (Date.now() - value.savedAt > 20 * 60 * 60 * 1000) return null;
    return value;
  } catch {
    return null;
  }
};

export const clearPending = (): void => localStorage.removeItem(PENDING_KEY);

const keyName = (jobId: string) => `tallyframe.key.${jobId}`;

export const rememberAccessKey = (jobId: string, key: string): void => localStorage.setItem(keyName(jobId), key);

export const recallAccessKey = (jobId: string): string | null => localStorage.getItem(keyName(jobId));

import { api, RequestError } from "./api";
import type { VideoInfo } from "./types";

interface CreateResponse {
  video: VideoInfo;
  partSize: number;
  partCount: number;
}

export interface UploadHandle {
  done: Promise<VideoInfo>;
  cancel: () => void;
  videoId: Promise<string>;
}

const putPart = (url: string, body: Blob, onProgress: (loaded: number) => void, signal: AbortSignal): Promise<string> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader("ETag");
        if (etag) resolve(etag.replace(/"/g, ""));
        else reject(new Error("The upload server didn't confirm a part."));
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}.`));
      }
    };
    xhr.onerror = () => reject(new Error("The connection dropped during the upload."));
    xhr.onabort = () => reject(new DOMException("Canceled", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const startUpload = (file: File, onProgress: (fraction: number) => void): UploadHandle => {
  const controller = new AbortController();
  let resolveId: (id: string) => void = () => undefined;
  const videoId = new Promise<string>((r) => {
    resolveId = r;
  });
  const done = (async () => {
    const created = await api<CreateResponse>("/api/v1/uploads", {
      method: "POST",
      json: { filename: file.name, sizeBytes: file.size, contentType: file.type || undefined },
    });
    const id = created.video.id;
    resolveId(id);
    const { partSize, partCount } = created;
    const loaded = new Array<number>(partCount).fill(0);
    const report = () => onProgress(Math.min(0.999, loaded.reduce((a, b) => a + b, 0) / file.size));
    const urls = new Map<number, string>();
    const fetchUrls = async (numbers: number[]) => {
      const res = await api<{ urls: Record<string, string> }>(`/api/v1/uploads/${id}/parts`, {
        method: "POST",
        json: { partNumbers: numbers },
      });
      for (const [n, url] of Object.entries(res.urls)) urls.set(Number(n), url);
    };
    const parts: { partNumber: number; etag: string }[] = [];
    let next = 1;
    const worker = async () => {
      while (next <= partCount) {
        if (controller.signal.aborted) throw new DOMException("Canceled", "AbortError");
        const n = next++;
        if (!urls.has(n)) {
          const batch = Array.from({ length: Math.min(50, partCount - n + 1) }, (_, i) => n + i).filter((x) => !urls.has(x));
          await fetchUrls(batch);
        }
        const blob = file.slice((n - 1) * partSize, Math.min(file.size, n * partSize));
        let attempt = 0;
        for (;;) {
          try {
            const etag = await putPart(urls.get(n) ?? "", blob, (l) => {
              loaded[n - 1] = l;
              report();
            }, controller.signal);
            parts.push({ partNumber: n, etag });
            loaded[n - 1] = blob.size;
            report();
            break;
          } catch (error) {
            if (controller.signal.aborted || attempt >= 4) throw error;
            attempt++;
            loaded[n - 1] = 0;
            await wait(1000 * 2 ** attempt);
            if (attempt >= 2) await fetchUrls([n]);
          }
        }
      }
    };
    const concurrency = Math.min(4, partCount);
    await Promise.all(Array.from({ length: concurrency }, worker));
    parts.sort((a, b) => a.partNumber - b.partNumber);
    let result: { video: VideoInfo } | null = null;
    for (let attempt = 0; attempt < 3 && !result; attempt++) {
      try {
        result = await api<{ video: VideoInfo }>(`/api/v1/uploads/${id}/complete`, { method: "POST", json: { parts } });
      } catch (error) {
        if (!(error instanceof RequestError) || error.status < 500 || attempt === 2) throw error;
        await wait(2000);
      }
    }
    onProgress(1);
    if (!result) throw new Error("The upload couldn't be finished.");
    return result.video;
  })();
  return {
    done,
    videoId,
    cancel: () => {
      controller.abort();
      videoId.then((id) => api(`/api/v1/uploads/${id}`, { method: "DELETE" }).catch(() => undefined));
    },
  };
};

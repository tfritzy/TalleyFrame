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
    xhr.timeout = Math.max(120_000, Math.ceil(body.size / 50));
    xhr.ontimeout = () => reject(new Error("The upload stalled."));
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

export type Produce = (write: (data: Uint8Array, position: number) => Promise<void>, signal: AbortSignal) => Promise<void>;

export const startStreamUpload = (
  filename: string,
  estimatedBytes: number,
  produce: Produce,
  onProgress: (fraction: number) => void,
  onSent: (bytes: number) => void = () => undefined,
  onTotal: (bytes: number) => void = () => undefined,
): UploadHandle => {
  const controller = new AbortController();
  let resolveId: (id: string) => void = () => undefined;
  const videoId = new Promise<string>((r) => {
    resolveId = r;
  });
  const done = (async () => {
    const created = await api<CreateResponse>("/api/v1/uploads", {
      method: "POST",
      json: { filename, sizeBytes: Math.max(estimatedBytes, 1), contentType: "video/mp4" },
    });
    const id = created.video.id;
    resolveId(id);
    const { partSize } = created;
    const parts: { partNumber: number; etag: string }[] = [];
    const inFlight = new Set<Promise<void>>();
    let pending: Uint8Array[] = [];
    let pendingBytes = 0;
    let written = 0;
    let partNumber = 0;
    let sent = 0;
    const partial = new Map<number, number>();
    const reportSent = () => onSent(sent + [...partial.values()].reduce((a, b) => a + b, 0));
    let failure: unknown = null;
    const sendPart = (blob: Blob) => {
      const n = ++partNumber;
      const task = (async () => {
        let attempt = 0;
        for (;;) {
          try {
            const res = await api<{ urls: Record<string, string> }>(`/api/v1/uploads/${id}/parts`, { method: "POST", json: { partNumbers: [n] } });
            const etag = await putPart(res.urls[String(n)] ?? "", blob, (loaded) => {
              partial.set(n, loaded);
              reportSent();
            }, controller.signal);
            parts.push({ partNumber: n, etag });
            partial.delete(n);
            sent += blob.size;
            reportSent();
            return;
          } catch (error) {
            partial.delete(n);
            reportSent();
            if (controller.signal.aborted || attempt >= 4) throw error;
            attempt++;
            await wait(1000 * 2 ** attempt);
          }
        }
      })();
      const tracked = task.catch((error: unknown) => {
        failure = error;
      });
      inFlight.add(tracked);
      tracked.finally(() => inFlight.delete(tracked));
    };
    const takePart = (size: number): Blob => {
      const out: Uint8Array[] = [];
      let need = size;
      while (need > 0 && pending.length > 0) {
        const head = pending[0];
        if (head.length <= need) {
          out.push(head);
          pending.shift();
          need -= head.length;
        } else {
          out.push(head.subarray(0, need));
          pending[0] = head.subarray(need);
          need = 0;
        }
      }
      pendingBytes -= size - need;
      return new Blob(out.map((c) => c.slice()));
    };
    const patch = (data: Uint8Array, position: number): Uint8Array => {
      const back = written - position;
      if (back > pendingBytes) throw new Error("The video couldn't be prepared for upload in this browser.");
      const overlap = Math.min(back, data.length);
      let offset = pendingBytes - back;
      let copied = 0;
      for (const chunk of pending) {
        if (copied >= overlap) break;
        if (offset >= chunk.length) {
          offset -= chunk.length;
          continue;
        }
        const n = Math.min(chunk.length - offset, overlap - copied);
        chunk.set(data.subarray(copied, copied + n), offset);
        copied += n;
        offset = 0;
      }
      return data.subarray(overlap);
    };
    const write = async (incoming: Uint8Array, position: number) => {
      if (failure) throw failure;
      if (position > written) throw new Error("The video couldn't be prepared for upload in this browser.");
      const data = position < written ? patch(incoming.slice(), position) : incoming.slice();
      if (data.length === 0) return;
      pending.push(data);
      pendingBytes += data.length;
      written += data.length;
      while (pendingBytes >= partSize) {
        while (inFlight.size >= 2) await Promise.race(inFlight);
        if (failure) throw failure;
        sendPart(takePart(partSize));
      }
    };
    await produce(write, controller.signal);
    onTotal(written);
    if (pendingBytes > 0 || partNumber === 0) sendPart(takePart(pendingBytes));
    pending = [];
    await Promise.all(inFlight);
    if (failure) throw failure;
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

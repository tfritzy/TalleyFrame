import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, storageBackend } from "@/lib/env";
import { hmac, verifyHmac } from "./sign";

export interface CompletedPart {
  partNumber: number;
  etag: string;
}

export interface Storage {
  createMultipart(key: string, contentType: string): Promise<string>;
  partUrl(key: string, uploadId: string, partNumber: number): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: CompletedPart[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  getUrl(key: string, expiresSeconds: number, downloadName?: string): Promise<string>;
  putUrl(key: string, contentType: string, expiresSeconds: number): Promise<string>;
  getObject(key: string): Promise<Buffer | null>;
  putObject(key: string, body: Buffer | string, contentType: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

const disposition = (name: string): string =>
  `attachment; filename="${name.replace(/[^\w.\- ]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`;

const r2 = (): Storage => {
  const e = env();
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: e.R2_ACCESS_KEY_ID, secretAccessKey: e.R2_SECRET_ACCESS_KEY },
  });
  const Bucket = e.R2_BUCKET;
  return {
    async createMultipart(key, contentType) {
      const out = await client.send(new CreateMultipartUploadCommand({ Bucket, Key: key, ContentType: contentType }));
      if (!out.UploadId) throw new Error("Storage did not start the upload");
      return out.UploadId;
    },
    partUrl: (key, uploadId, partNumber) =>
      getSignedUrl(client, new UploadPartCommand({ Bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), {
        expiresIn: 6 * 3600,
      }),
    async completeMultipart(key, uploadId, parts) {
      await client.send(
        new CompleteMultipartUploadCommand({
          Bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: {
            Parts: [...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
          },
        }),
      );
    },
    async abortMultipart(key, uploadId) {
      await client.send(new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId: uploadId })).catch(() => undefined);
    },
    getUrl: (key, expiresSeconds, downloadName) =>
      getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: downloadName ? disposition(downloadName) : undefined,
        }),
        { expiresIn: expiresSeconds },
      ),
    putUrl: (key, contentType, expiresSeconds) =>
      getSignedUrl(client, new PutObjectCommand({ Bucket, Key: key, ContentType: contentType }), { expiresIn: expiresSeconds }),
    async getObject(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if (!out.Body) return null;
        return Buffer.from(await out.Body.transformToByteArray());
      } catch (error) {
        if (error instanceof Error && error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    async putObject(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async deletePrefix(prefix) {
      let token: string | undefined;
      do {
        const list = await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (list.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length > 0) await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys } }));
        token = list.IsTruncated ? list.NextContinuationToken : undefined;
      } while (token);
    },
  };
};

export const localRoot = (): string => path.resolve(env().LOCAL_STORAGE_DIR);

export const safeLocalPath = (key: string): string => {
  const root = localRoot();
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) throw new Error("Bad storage key");
  return full;
};

const localUrl = (op: string, params: Record<string, string>, expiresSeconds: number): string => {
  const expires = String(Math.floor(Date.now() / 1000) + expiresSeconds);
  const query = new URLSearchParams({ op, ...params, expires });
  query.set("sig", hmac("storage", query.toString()));
  return `${env().PUBLIC_URL}/api/dev/storage?${query.toString()}`;
};

export const verifyLocalUrl = (search: URLSearchParams): boolean => {
  const sig = search.get("sig");
  const copy = new URLSearchParams(search);
  copy.delete("sig");
  const expires = Number(copy.get("expires"));
  return Number.isFinite(expires) && expires * 1000 > Date.now() && verifyHmac("storage", copy.toString(), sig);
};

export const localPartPath = (key: string, uploadId: string, partNumber: number): string =>
  safeLocalPath(`.multipart/${uploadId}/${String(partNumber).padStart(5, "0")}`) + `-${path.basename(key)}`;

const local = (): Storage => ({
  async createMultipart() {
    return crypto.randomUUID();
  },
  async partUrl(key, uploadId, partNumber) {
    return localUrl("part", { key, uploadId, part: String(partNumber) }, 6 * 3600);
  },
  async completeMultipart(key, uploadId, parts) {
    const target = safeLocalPath(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.alloc(0));
    for (const part of [...parts].sort((a, b) => a.partNumber - b.partNumber)) {
      await appendFile(target, await readFile(localPartPath(key, uploadId, part.partNumber)));
    }
    await rm(safeLocalPath(`.multipart/${uploadId}`), { recursive: true, force: true });
  },
  async abortMultipart(_key, uploadId) {
    await rm(safeLocalPath(`.multipart/${uploadId}`), { recursive: true, force: true });
  },
  async getUrl(key, expiresSeconds, downloadName) {
    return localUrl("get", downloadName ? { key, name: downloadName } : { key }, expiresSeconds);
  },
  async putUrl(key, contentType, expiresSeconds) {
    return localUrl("put", { key, contentType }, expiresSeconds);
  },
  async getObject(key) {
    try {
      return await readFile(safeLocalPath(key));
    } catch {
      return null;
    }
  },
  async putObject(key, body) {
    const target = safeLocalPath(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  },
  async deletePrefix(prefix) {
    const target = safeLocalPath(prefix);
    await rm(target, { recursive: true, force: true });
  },
});

let cached: Storage | null = null;

export const storage = (): Storage => {
  if (!cached) cached = storageBackend() === "r2" ? r2() : local();
  return cached;
};

export const localFileStream = async (key: string) => {
  const full = safeLocalPath(key);
  const info = await stat(full);
  return { stream: createReadStream(full), size: info.size, full };
};

export const listLocal = async (dir: string): Promise<string[]> => readdir(safeLocalPath(dir)).catch(() => []);

export const videoKey = (owner: { userId?: string | null; guestId?: string | null }, videoId: string): string =>
  owner.userId ? `u/${owner.userId}/v/${videoId}/source` : `g/${owner.guestId}/v/${videoId}/source`;

export const jobPrefix = (owner: { userId?: string | null; guestId?: string | null }, jobId: string): string =>
  owner.userId ? `u/${owner.userId}/j/${jobId}/` : `g/${owner.guestId}/j/${jobId}/`;

export const PART_SIZE = 16 * 1024 * 1024;
export const MAX_PARTS = 10_000;

export const partSizeFor = (sizeBytes: number): number => {
  let size = PART_SIZE;
  while (Math.ceil(sizeBytes / size) > MAX_PARTS) size *= 2;
  return size;
};

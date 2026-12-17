import { mkdir, writeFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { storageBackend } from "@/lib/env";
import { localPartPath, safeLocalPath, verifyLocalUrl } from "@/lib/server/storage";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "ETag, Content-Length, Content-Range",
};

const deny = (status: number, message: string) => new Response(message, { status, headers: corsHeaders });

const check = (request: Request): URLSearchParams | Response => {
  if (storageBackend() !== "local") return deny(404, "Not found");
  const search = new URL(request.url).searchParams;
  if (!verifyLocalUrl(search)) return deny(403, "Link expired or invalid");
  return search;
};

export const OPTIONS = async () => new Response(null, { status: 204, headers: corsHeaders });

export const PUT = async (request: Request) => {
  const search = check(request);
  if (search instanceof Response) return search;
  const key = search.get("key") ?? "";
  const body = Buffer.from(await request.arrayBuffer());
  const op = search.get("op");
  let target: string;
  if (op === "part") {
    target = localPartPath(key, search.get("uploadId") ?? "", Number(search.get("part")));
  } else if (op === "put") {
    target = safeLocalPath(key);
  } else {
    return deny(400, "Bad operation");
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, body);
  return new Response(null, { status: 200, headers: { ...corsHeaders, ETag: `"${body.length}-${Date.now()}"` } });
};

const contentType = (key: string): string => {
  if (key.endsWith(".mp4")) return "video/mp4";
  if (key.endsWith(".jpg")) return "image/jpeg";
  if (key.endsWith(".gz")) return "application/gzip";
  return "application/octet-stream";
};

const serve = async (request: Request, head: boolean) => {
  const search = check(request);
  if (search instanceof Response) return search;
  if (search.get("op") !== "get") return deny(400, "Bad operation");
  const key = search.get("key") ?? "";
  let full: string;
  let size: number;
  try {
    full = safeLocalPath(key);
    size = (await stat(full)).size;
  } catch {
    return deny(404, "Not found");
  }
  const headers: Record<string, string> = { ...corsHeaders, "Content-Type": contentType(key), "Accept-Ranges": "bytes" };
  const name = search.get("name");
  if (name) headers["Content-Disposition"] = `attachment; filename="${name.replace(/"/g, "")}"`;
  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range && size > 0) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(size === 0 ? 0 : end - start + 1);
  if (head || size === 0) return new Response(null, { status, headers });
  const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream<Uint8Array>;
  return new Response(stream, { status, headers });
};

export const GET = async (request: Request) => serve(request, false);
export const HEAD = async (request: Request) => serve(request, true);

import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { video, type VideoPreview } from "@/lib/db/schema";
import { GUEST_MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES, PREVIEW_FRAMES } from "@/lib/core/plans";
import { planTargets, type CameraView } from "@/lib/core/targets";
import { ownerOf, type Actor, type Owner } from "./actor";
import { badRequest, notFound } from "./errors";
import { probe } from "./media";
import { limit } from "./rate-limit";
import { partSizeFor, storage, videoKey } from "./storage";
import { runPreview } from "./worker";
import { track } from "./analytics";

export type VideoRow = typeof video.$inferSelect;

const MOTION_SECONDS = 6;

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|avi|mkv|webm|mts|m2ts|ts|3gp|asf|wmv|flv|mpg|mpeg)$/i;

export const createUploadInput = z.object({
  filename: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().positive(),
  contentType: z.string().max(100).optional(),
});

const ownerFilter = (owner: Owner) => (owner.userId ? eq(video.userId, owner.userId) : eq(video.guestId, owner.guestId ?? ""));

export const getVideo = async (actor: Actor, id: string): Promise<VideoRow> => {
  if (!z.string().uuid().safeParse(id).success) throw notFound("We couldn't find that video.");
  const [row] = await db.select().from(video).where(and(eq(video.id, id), ownerFilter(ownerOf(actor)))).limit(1);
  if (!row || row.status === "deleted") throw notFound("We couldn't find that video.");
  return row;
};

export const createUpload = async (actor: Actor, raw: unknown, ip: string) => {
  const input = createUploadInput.parse(raw);
  const contentType = input.contentType && input.contentType.startsWith("video/") ? input.contentType : "video/mp4";
  if (!(input.contentType?.startsWith("video/") || VIDEO_EXTENSIONS.test(input.filename))) {
    throw badRequest("That file doesn't look like a video. Upload an MP4, MOV or other common video file.");
  }
  const max = actor.kind === "guest" ? GUEST_MAX_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
  if (input.sizeBytes > max) {
    throw badRequest(
      actor.kind === "guest"
        ? "Videos over 2 GB need a free account. Sign up and upload again."
        : "Videos can be up to 50 GB. Trim it or lower the resolution and try again.",
    );
  }
  if (actor.kind === "guest") {
    await limit(`upload:guest:${actor.guestId}`, 6, 86_400, "You've uploaded several videos today. Create a free account to keep going.");
    await limit(`upload:ip:${ip}`, 20, 86_400);
  } else {
    await limit(`upload:user:${actor.userId}`, 100, 86_400, "You've reached today's upload limit. Contact support if you need more.");
  }
  const owner = ownerOf(actor);
  const id = crypto.randomUUID();
  const objectKey = videoKey(owner, id);
  const multipartId = await storage().createMultipart(objectKey, contentType);
  const [row] = await db
    .insert(video)
    .values({
      id,
      userId: owner.userId,
      guestId: owner.guestId,
      objectKey,
      multipartId,
      filename: input.filename,
      sizeBytes: input.sizeBytes,
      contentType,
    })
    .returning();
  await track("upload_started", owner, { sizeMb: Math.round(input.sizeBytes / 1e6) });
  const partSize = partSizeFor(input.sizeBytes);
  return { video: row, partSize, partCount: Math.ceil(input.sizeBytes / partSize) };
};

export const partUrls = async (actor: Actor, id: string, raw: unknown) => {
  const { partNumbers } = z.object({ partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(100) }).parse(raw);
  const row = await getVideo(actor, id);
  if (row.status !== "uploading" || !row.multipartId) throw badRequest("This upload has already finished.");
  const urls = await Promise.all(partNumbers.map((n) => storage().partUrl(row.objectKey, row.multipartId ?? "", n)));
  return { urls: Object.fromEntries(partNumbers.map((n, i) => [n, urls[i]])) };
};

export const completeUpload = async (actor: Actor, id: string, raw: unknown) => {
  const { parts } = z
    .object({ parts: z.array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1).max(200) })).min(1).max(10_000) })
    .parse(raw);
  const row = await getVideo(actor, id);
  if (row.status === "ready") return row;
  if (row.status !== "uploading" || !row.multipartId) throw badRequest("This upload can't be finished. Please upload the video again.");
  await storage().completeMultipart(row.objectKey, row.multipartId, parts);
  await db.update(video).set({ status: "processing", multipartId: null }).where(eq(video.id, row.id));
  let info;
  try {
    info = await probe(await storage().getUrl(row.objectKey, 900));
  } catch (error) {
    console.error("probe failed", error);
    info = null;
  }
  if (!info) {
    await storage().deletePrefix(row.objectKey);
    const [failed] = await db
      .update(video)
      .set({ status: "failed", error: "We couldn't read this file as a video. Export it as MP4 and upload it again. For a security recorder, use the MP4 export in the recorder or its player." })
      .where(eq(video.id, row.id))
      .returning();
    return failed;
  }
  const [ready] = await db
    .update(video)
    .set({
      status: "ready",
      durationSeconds: info.durationSeconds,
      width: info.width,
      height: info.height,
      fps: info.fps,
      recordedAt: info.recordedAt,
      sizeBytes: info.sizeBytes ?? row.sizeBytes,
      readyAt: new Date(),
    })
    .where(eq(video.id, row.id))
    .returning();
  await track("upload_finished", ownerOf(actor), { seconds: Math.round(info.durationSeconds) });
  return ready;
};

export const abortUpload = async (actor: Actor, id: string) => {
  const row = await getVideo(actor, id);
  if (row.status === "uploading" && row.multipartId) await storage().abortMultipart(row.objectKey, row.multipartId);
  await storage().deletePrefix(row.objectKey.replace(/source$/, ""));
  await db.update(video).set({ status: "deleted" }).where(eq(video.id, row.id));
};

export const previewTimes = (duration: number, start = 0, end?: number | null): number[] => {
  const to = Math.min(duration, end ?? duration);
  const span = Math.max(0, to - start);
  if (span < 1) return [Math.max(0, start)];
  return Array.from({ length: PREVIEW_FRAMES }, (_, i) => Number((start + span * (0.05 + (0.9 * i) / Math.max(1, PREVIEW_FRAMES - 1))).toFixed(2)));
};

export const previewKeyFor = (targets: string[]): string =>
  createHash("sha256")
    .update(`auto2:${[...targets].map((t) => t.trim().toLowerCase()).sort().join("|")}`)
    .digest("hex")
    .slice(0, 16);

const normTarget = (t: string): string => t.trim().toLowerCase();

export const previewViewFor = (row: VideoRow, targets: string[]): CameraView => {
  const p = row.preview;
  if (!p) return "side";
  const covers = p.targets ? targets.every((t) => p.targets?.includes(normTarget(t))) : p.key === previewKeyFor(targets);
  return covers ? (p.view ?? "side") : "side";
};

const planFor = (targets: string[], view: CameraView) => {
  try {
    return planTargets(targets, view);
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : "Check what you want to count.");
  }
};

export const previewVideo = async (actor: Actor, id: string, raw: unknown) => {
  const { targets } = z.object({ targets: z.array(z.string().max(60)).min(1).max(20) }).parse(raw);
  const side = planFor(targets, "side");
  const row = await getVideo(actor, id);
  if (row.status !== "ready" || !row.durationSeconds) throw badRequest("The video is still uploading.");
  const key = previewKeyFor(targets);
  if (row.preview?.key === key) return withUrls(row.preview);
  const owner = ownerOf(actor);
  await limit(`preview:${owner.userId ?? owner.guestId}`, 40, 86_400, "You've checked a lot of previews today. Start the count to see full results.");
  const times = previewTimes(row.durationSeconds);
  const sourceUrl = await storage().getUrl(row.objectKey, 900);
  const run = async (plan: ReturnType<typeof planTargets>, view: CameraView): Promise<VideoPreview> => {
    const prefix = row.objectKey.replace(/source$/, `frames/${key}-${plan.model}-`);
    const frameKeys = times.map((_, i) => `${prefix}${i}.jpg`);
    const result = await runPreview({
      video_url: sourceUrl,
      model: plan.model,
      classes: plan.classes,
      times,
      frame_urls: await Promise.all(frameKeys.map((k) => storage().putUrl(k, "image/jpeg", 900))),
      motion: motionWindow(row.durationSeconds ?? 0),
    });
    return {
      key,
      targets: targets.map(normTarget),
      view,
      labels: result.labels,
      frames: result.frames.map((f) => ({ ...f, objectKey: frameKeys[times.indexOf(f.t)] ?? frameKeys[0] })),
      tracks: result.tracks ?? [],
    };
  };
  let preview = await run(side, "side");
  if (side.model === "everyday" && found(preview) === 0) {
    const above = await run(planFor(targets, "overhead"), "overhead");
    if (found(above) > 0) preview = above;
  }
  await db.update(video).set({ preview, previewAt: new Date() }).where(eq(video.id, row.id));
  await track("preview_run", owner, { model: preview.view === "overhead" ? "open" : side.model, view: preview.view ?? "side" });
  return withUrls(preview);
};

export const motionWindow = (duration: number): { start: number; seconds: number; fps: number } => {
  const seconds = Math.min(MOTION_SECONDS, duration);
  return { start: Number(Math.max(0, duration / 2 - seconds / 2).toFixed(2)), seconds: Number(seconds.toFixed(2)), fps: 10 };
};

const found = (preview: VideoPreview): number => preview.frames.reduce((n, f) => n + f.boxes.length, 0);

const withUrls = async (preview: VideoPreview) => ({
  view: preview.view ?? "side",
  labels: preview.labels,
  tracks: preview.tracks ?? [],
  frames: await Promise.all(
    preview.frames.map(async (f) => ({
      t: f.t,
      width: f.width,
      height: f.height,
      boxes: f.boxes,
      url: await storage().getUrl(f.objectKey, 3600),
    })),
  ),
});

export const claimGuestVideos = async (guestId: string, userId: string): Promise<void> => {
  await db.update(video).set({ userId, guestId: null }).where(and(eq(video.guestId, guestId), isNull(video.userId)));
};

export const videoJson = async (row: VideoRow) => ({
  id: row.id,
  filename: row.filename,
  sizeBytes: row.sizeBytes,
  status: row.status,
  error: row.error,
  durationSeconds: row.durationSeconds,
  width: row.width,
  height: row.height,
  fps: row.fps,
  recordedAt: row.recordedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  sourceUrl: row.status === "ready" ? await storage().getUrl(row.objectKey, 3600) : null,
});

import { gunzipSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { createEmailVerificationToken } from "better-auth/api";
import { z } from "zod";
import { db } from "@/lib/db";
import { customer, job, user, video } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { sendCountFailedEmail, sendCountFinishedEmail, type CountReadyEmail } from "@/lib/email";
import { DIRECTION_COLORS } from "@/components/region-colors";
import {
  computeCounts,
  directionNames,
  parseRegions,
  toSummary,
  SUMMARY_VERSION,
  type CountSummary,
  type LineResult,
  type Region,
  type Tracks,
} from "@/lib/core/counting";
import { cleanTracks } from "@/lib/core/clean-tracks";
import { GUEST_RETENTION_HOURS, MAX_COUNT_SECONDS, RETENTION_DAYS, chargeFor, formatDuration, formatMinutes, leftoverFor, quote, type Detail } from "@/lib/core/plans";
import { planTargets, viewOf } from "@/lib/core/targets";
import { capitalize, countOf, plural } from "@/lib/core/text";
import { ownerOf, type Actor, type Owner, type UserActor } from "./actor";
import { track } from "./analytics";
import { refundPayment, videoCheckout } from "./billing";
import { ApiError, badRequest, conflict, forbidden, notFound, paymentRequired } from "./errors";
import { pruneRateLimits } from "./rate-limit";
import { jobToken, verifyHmac } from "./sign";
import { jobPrefix, storage } from "./storage";
import { allowanceFor, lockCustomer } from "./usage";
import { getVideo, claimGuestVideos } from "./videos";
import { callbackUrl, spawnCount } from "./worker";

export type JobRow = typeof job.$inferSelect;

const isTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const createCountInput = z.object({
  videoId: z.string().uuid(),
  name: z.string().trim().max(120).optional(),
  targets: z.array(z.string().max(60)).min(1).max(100),
  detail: z.enum(["standard", "high"]).default("standard"),
  view: z.enum(["side", "overhead"]).optional(),
  regions: z.array(z.unknown()).max(20).default([]),
  trimStart: z.number().min(0).optional(),
  trimEnd: z.number().positive().nullable().optional(),
  recordedAt: z.string().datetime({ offset: true }).nullable().optional(),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone.").nullable().optional(),
  notify: z.boolean().default(true),
});

const ownerFilter = (owner: Owner) => (owner.userId ? eq(job.userId, owner.userId) : eq(job.guestId, owner.guestId ?? ""));

const baseName = (filename: string): string => filename.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 120) || "Untitled count";

export const removedOf = (row: Pick<JobRow, "removed">): string[] =>
  Array.isArray(row.removed) ? row.removed.filter((k): k is string => typeof k === "string") : [];

const regionsOf = (row: JobRow): Region[] => {
  try {
    return parseRegions(row.regions);
  } catch {
    return [];
  }
};

export const getJob = async (actor: Actor, id: string): Promise<JobRow> => {
  if (!z.string().uuid().safeParse(id).success) throw notFound("We couldn't find that count.");
  const [row] = await db.select().from(job).where(and(eq(job.id, id), ownerFilter(ownerOf(actor)))).limit(1);
  if (!row) throw notFound("We couldn't find that count.");
  return row;
};

export const createCount = async (actor: Actor, raw: unknown): Promise<JobRow> => {
  const input = createCountInput.parse(raw);
  const v = await getVideo(actor, input.videoId);
  if (v.status !== "ready" || !v.durationSeconds) throw badRequest("Wait for the video to finish uploading.");
  let regions: Region[];
  let plan;
  try {
    regions = parseRegions(input.regions);
    plan = planTargets(input.targets);
  } catch (error) {
    throw badRequest(error instanceof Error ? error.message : "Check your settings.");
  }
  const start = Math.min(input.trimStart ?? 0, v.durationSeconds);
  const end = input.trimEnd == null ? v.durationSeconds : Math.min(input.trimEnd, v.durationSeconds);
  if (end - start < 1) throw badRequest("Choose at least one second of video to count.");
  const counted = end - start;
  const detail: Detail = input.detail;
  const q = quote(counted, detail);
  const owner = ownerOf(actor);
  const recordedAt = input.recordedAt !== undefined ? (input.recordedAt ? new Date(input.recordedAt) : null) : v.recordedAt;
  const [row] = await db
    .insert(job)
    .values({
      userId: owner.userId,
      guestId: owner.guestId,
      videoId: v.id,
      name: input.name || baseName(v.filename),
      model: plan.model,
      classes: plan.classes,
      prompts: input.targets,
      detail,
      regions,
      status: "draft",
      durationSeconds: counted,
      trimStart: start,
      trimEnd: end >= v.durationSeconds - 0.01 ? null : end,
      recordedAt,
      timeZone: input.timeZone ?? null,
      width: v.width,
      height: v.height,
      multiplier: q.multiplier,
      billableTenths: q.billableTenths,
      amountCents: null,
      notify: input.notify,
    })
    .returning();
  return row;
};

const hasStartedBefore = async (userId: string, exceptId: string): Promise<boolean> => {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(job)
    .where(and(eq(job.userId, userId), ne(job.id, exceptId), inArray(job.status, ["queued", "running", "done", "failed"])));
  return Number(row?.n ?? 0) > 0;
};

export const startCount = async (actor: UserActor, id: string, raw: unknown): Promise<{ job: JobRow; checkoutUrl?: string }> => {
  z.object({ billing: z.enum(["plan", "pay"]).optional() }).parse(raw ?? {});
  const current = await getJob(actor, id);
  if (current.status !== "draft" && current.status !== "awaiting_payment") throw conflict("This count has already started.");
  if (!actor.emailVerified && (await hasStartedBefore(actor.userId, id))) {
    throw new ApiError(403, "verify_email", "Confirm your email address to start another count. Check your inbox for the link.");
  }
  const counted = current.durationSeconds ?? 0;
  if (counted > MAX_COUNT_SECONDS + 0.5) {
    throw badRequest("A count can cover up to 24 hours of video. Choose a part of the video up to 24 hours long.");
  }
  const prepared = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(job).where(eq(job.id, id)).for("update").limit(1);
    if (!locked || (locked.status !== "draft" && locked.status !== "awaiting_payment")) throw conflict("This count has already started.");
    const cust = await lockCustomer(actor.userId, tx);
    const allowance = await allowanceFor(cust, tx);
    const free = allowance.unlimited ? locked.billableTenths : allowance.remainingTenths + allowance.extraTenths;
    const charge = chargeFor(locked.billableTenths, free);
    if (charge.cents > 0) {
      const planTenths = Math.min(allowance.remainingTenths, locked.billableTenths);
      const extraUsed = Math.min(allowance.extraTenths, locked.billableTenths - planTenths);
      return { row: locked, charge, planTenths, extraUsed };
    }
    const planTenths = allowance.unlimited ? 0 : Math.min(allowance.remainingTenths, locked.billableTenths);
    const extraTenths = allowance.unlimited ? 0 : locked.billableTenths - planTenths;
    if (extraTenths > 0) {
      await tx
        .update(customer)
        .set({ extraTenths: sql`${customer.extraTenths} - ${extraTenths}`, updatedAt: new Date() })
        .where(eq(customer.userId, actor.userId));
    }
    const now = new Date();
    const [row] = await tx
      .update(job)
      .set({
        status: "queued",
        billing: "plan",
        planTenths,
        extraTenths,
        startedAt: now,
        heartbeatAt: now,
        expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86_400_000),
      })
      .where(eq(job.id, id))
      .returning();
    return { row, charge, planTenths, extraUsed: extraTenths };
  });
  if (prepared.charge.cents === 0) {
    await track("count_started", ownerOf(actor), { billing: "plan", minutes: prepared.row.billableTenths / 10, model: prepared.row.model });
    return { job: await dispatch(prepared.row) };
  }
  const { charge } = prepared;
  const counting =
    charge.freeTenths > 0
      ? `${formatMinutes(charge.paidTenths / 10)} of counting at $2 an hour, after ${formatMinutes(charge.freeTenths / 10)} free`
      : `${formatMinutes(charge.paidTenths / 10)} of counting at $2 an hour`;
  const description = charge.leftoverTenths >= 10 ? `${counting}. The other ${formatMinutes(charge.leftoverTenths / 10)} stay on your account.` : counting;
  const checkout = await videoCheckout(actor, current.id, current.name, description, charge.cents);
  const [row] = await db
    .update(job)
    .set({ status: "awaiting_payment", billing: "pay", amountCents: charge.cents, planTenths: prepared.planTenths, extraTenths: prepared.extraUsed, stripeSessionId: checkout.id })
    .where(eq(job.id, current.id))
    .returning();
  await track("checkout_started", ownerOf(actor), { kind: "video", cents: charge.cents });
  return { job: row, checkoutUrl: checkout.url };
};

export const dispatch = async (row: JobRow): Promise<JobRow> => {
  const [v] = row.videoId ? await db.select().from(video).where(eq(video.id, row.videoId)).limit(1) : [];
  if (!v || v.status !== "ready") return failJob(row, "The uploaded video is no longer available. Please upload it again.");
  const prefix = jobPrefix(row, row.id);
  const keys = { tracks: `${prefix}tracks.json.gz`, preview: `${prefix}preview.mp4`, poster: `${prefix}poster.jpg` };
  const s = storage();
  const day = 24 * 3600;
  try {
    await spawnCount({
      job_id: row.id,
      token: jobToken(row.id),
      callback_url: callbackUrl(row.id),
      video_url: await s.getUrl(v.objectKey, day),
      model: row.model,
      classes: row.classes,
      detail: row.detail,
      trim_start: row.trimStart,
      trim_end: row.trimEnd,
      outputs: {
        tracks: await s.putUrl(keys.tracks, "application/gzip", day),
        preview: await s.putUrl(keys.preview, "video/mp4", day),
        poster: await s.putUrl(keys.poster, "image/jpeg", day),
      },
    }, (row.trimEnd ?? v.durationSeconds ?? 0) - row.trimStart);
  } catch (error) {
    console.error("spawn failed", error);
    return failJob(row, "We couldn't start the counting service. Please try again in a few minutes.");
  }
  const [updated] = await db
    .update(job)
    .set({
      tracksKey: keys.tracks,
      previewKey: keys.preview,
      posterKey: keys.poster,
      attempts: sql`${job.attempts} + 1`,
      heartbeatAt: new Date(),
      step: sql`coalesce(${job.step}, 'waiting')`,
    })
    .where(eq(job.id, row.id))
    .returning();
  return updated;
};

export const onVideoPaid = async (jobId: string, paymentIntentId: string | null, sessionId: string): Promise<void> => {
  const now = new Date();
  const [row] = await db
    .update(job)
    .set({
      status: "queued",
      startedAt: now,
      heartbeatAt: now,
      stripePaymentIntentId: paymentIntentId,
      stripeSessionId: sessionId,
      expiresAt: new Date(now.getTime() + RETENTION_DAYS * 86_400_000),
    })
    .where(and(eq(job.id, jobId), inArray(job.status, ["awaiting_payment", "draft"])))
    .returning();
  if (!row) {
    if (paymentIntentId) {
      const [existing] = await db.select().from(job).where(eq(job.id, jobId)).limit(1);
      if (!existing || existing.stripePaymentIntentId !== paymentIntentId) await refundPayment(paymentIntentId);
    }
    return;
  }
  await adjustBalance(row.userId, paidBalanceChange(row));
  await track("video_paid", ownerOf2(row), { cents: row.amountCents ?? 0 });
  await track("count_started", ownerOf2(row), { billing: "pay", minutes: row.billableTenths / 10, model: row.model });
  await dispatch(row);
};

const ownerOf2 = (row: JobRow): Owner => ({ userId: row.userId, guestId: row.guestId });

export const paidBalanceChange = (row: Pick<JobRow, "amountCents" | "billableTenths" | "planTenths" | "extraTenths">): number =>
  leftoverFor(row.amountCents ?? 0, row.billableTenths - row.planTenths - row.extraTenths) - row.extraTenths;

const adjustBalance = async (userId: string | null, tenths: number): Promise<void> => {
  if (!userId || tenths === 0) return;
  await db
    .update(customer)
    .set({ extraTenths: sql`greatest(0, ${customer.extraTenths} + ${tenths})`, updatedAt: new Date() })
    .where(eq(customer.userId, userId));
};

export const loadTracks = async (row: JobRow): Promise<Tracks | null> => {
  if (!row.tracksKey) return null;
  const raw = await storage().getObject(row.tracksKey);
  if (!raw) return null;
  return cleanTracks(JSON.parse(gunzipSync(raw).toString("utf8")) as Tracks);
};

const summarize = async (row: JobRow): Promise<CountSummary | null> => {
  const tracks = await loadTracks(row);
  return tracks ? toSummary(computeCounts(tracks, regionsOf(row), removedOf(row))) : null;
};

export const appUrl = (path: string): string => `${env().PUBLIC_URL}${path}`;

const things = (labels: string[], n: number): string => {
  const kinds = [...new Set(labels)];
  const word = kinds.length === 1 ? kinds[0] : "object";
  return n === 1 ? word : plural(word);
};

const labelRows = (byLabel: Record<string, number>): { label: string; value: string }[] => {
  const entries = Object.entries(byLabel).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return entries.length > 1 ? entries.map(([l, n]) => ({ label: capitalize(plural(l)), value: n.toLocaleString("en-US") })) : [];
};

const lineTotals = (r: LineResult): Record<string, number> =>
  Object.fromEntries(Object.entries(r.byLabel).map(([l, v]) => [l, v.forward + v.backward]));

export const readyEmailContent = (
  row: Pick<JobRow, "name" | "summary" | "durationSeconds" | "trimStart" | "trimEnd" | "regions">,
  url: string,
  needsVerification: boolean,
): CountReadyEmail => {
  const summary = row.summary as CountSummary | null;
  const regions = regionsOf(row as JobRow);
  const seconds = (row.trimEnd ?? row.durationSeconds ?? 0) - (row.trimStart ?? 0);
  const base = { name: row.name, url, needsVerification, directions: [] as CountReadyEmail["directions"], rows: [] as CountReadyEmail["rows"] };
  const note = `${formatDuration(seconds)} of video`;
  if (!summary) return { ...base, headline: "Done", caption: "Your report is ready", note };
  const positive = (byLabel: Record<string, number>) => Object.keys(byLabel).filter((l) => byLabel[l] > 0);
  if (summary.regions.length === 0) {
    return { ...base, headline: summary.total.toLocaleString("en-US"), caption: `${things(positive(summary.totals), summary.total)} seen in the video`, rows: labelRows(summary.totals), note };
  }
  if (summary.regions.length === 1) {
    const r = summary.regions[0];
    if (r.kind === "line") {
      const totals = lineTotals(r);
      const source = regions.find((x) => x.id === r.id);
      const names = source?.kind === "line" ? directionNames(source, 16 / 9, r.heading) : { forward: "→", backward: "←" };
      const where = /^line \d+$/i.test(r.name) ? "the line" : r.name;
      return {
        ...base,
        headline: r.total.toLocaleString("en-US"),
        caption: `${things(positive(totals), r.total)} crossed ${where}`,
        directions: r.total > 0 ? [
          { arrow: names.forward, color: DIRECTION_COLORS.forward, value: r.forward },
          { arrow: names.backward, color: DIRECTION_COLORS.backward, value: r.backward },
        ] : [],
        rows: labelRows(totals),
        note,
      };
    }
    return {
      ...base,
      headline: r.total.toLocaleString("en-US"),
      caption: `${things(positive(r.byLabel), r.total)} went into ${r.name}`,
      rows: [...labelRows(r.byLabel), { label: "Most inside at once", value: r.peak.toLocaleString("en-US") }],
      note,
    };
  }
  const counted = summary.regions.reduce((n, r) => n + r.total, 0);
  return {
    ...base,
    headline: counted.toLocaleString("en-US"),
    caption: `counted across ${summary.regions.length} lines and areas`,
    rows: summary.regions.slice(0, 8).map((r) => {
      if (r.kind === "area") return { label: r.name, value: `${r.total.toLocaleString("en-US")} went in` };
      const source = regions.find((x) => x.id === r.id);
      const names = source?.kind === "line" ? directionNames(source, 16 / 9, r.heading) : { forward: "→", backward: "←" };
      return { label: r.name, value: `${names.forward} ${r.forward}   ${names.backward} ${r.backward}` };
    }),
    note,
  };
};

const notifyDone = async (row: JobRow): Promise<void> => {
  if (!row.userId || !row.notify || row.notifiedAt) return;
  const [u] = await db.select().from(user).where(eq(user.id, row.userId)).limit(1);
  if (!u) return;
  const path = `/app/counts/${row.id}`;
  let url = appUrl(path);
  if (!u.emailVerified) {
    const token = await createEmailVerificationToken(env().SECRET_KEY, u.email, undefined, 7 * 86_400);
    url = appUrl(`/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent(path)}`);
  }
  const claimed = await db
    .update(job)
    .set({ notifiedAt: new Date() })
    .where(and(eq(job.id, row.id), isNull(job.notifiedAt)))
    .returning({ id: job.id });
  if (claimed.length === 0) return;
  try {
    await sendCountFinishedEmail(u.email, readyEmailContent(row, url, !u.emailVerified));
  } catch (error) {
    console.error("finished email failed", error);
    await db.update(job).set({ notifiedAt: null }).where(eq(job.id, row.id));
  }
};

export const failJob = async (row: JobRow, message: string): Promise<JobRow> => {
  const [failed] = await db
    .update(job)
    .set({ status: "failed", error: message, finishedAt: new Date(), step: null, planTenths: 0, extraTenths: 0 })
    .where(and(eq(job.id, row.id), inArray(job.status, ["queued", "running", "draft", "awaiting_payment"])))
    .returning();
  if (!failed) {
    const [current] = await db.select().from(job).where(eq(job.id, row.id)).limit(1);
    return current;
  }
  let refund: "minutes" | "payment" | "none" = "none";
  if (row.billing === "plan" && row.userId) {
    if (row.extraTenths > 0) {
      await db
        .update(customer)
        .set({ extraTenths: sql`${customer.extraTenths} + ${row.extraTenths}`, updatedAt: new Date() })
        .where(eq(customer.userId, row.userId));
    }
    refund = "minutes";
  } else if (row.billing === "pay" && row.stripePaymentIntentId && !row.refundedAt) {
    try {
      await refundPayment(row.stripePaymentIntentId);
      await db.update(job).set({ refundedAt: new Date() }).where(eq(job.id, row.id));
      await adjustBalance(row.userId, -paidBalanceChange(row));
      refund = "payment";
    } catch (error) {
      console.error("refund failed", error);
    }
  }
  await track("count_failed", ownerOf2(row), { reason: message.slice(0, 80) });
  if (row.userId && row.notify && (row.status === "queued" || row.status === "running")) {
    const [u] = await db.select().from(user).where(eq(user.id, row.userId)).limit(1);
    if (u) {
      await sendCountFailedEmail(u.email, row.name, appUrl(`/app/counts/${row.id}`), message, refund).catch((error) =>
        console.error("failed email", error),
      );
    }
  }
  return failed;
};

const workerEvent = z.discriminatedUnion("event", [
  z.object({ event: z.literal("progress"), step: z.string().max(40), progress: z.number().min(0).max(1) }),
  z.object({
    event: z.literal("done"),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    duration: z.number().nonnegative(),
    objects: z.number().int().nonnegative(),
    seconds: z.number().nonnegative().optional(),
    detectSeconds: z.number().nonnegative().optional(),
    details: z.object({ asked: z.number(), answered: z.number(), cost: z.number() }).nullish(),
  }),
  z.object({ event: z.literal("failed"), error: z.string().max(500), detail: z.string().max(1000).optional() }),
]);

const STEP_ORDER = ["waiting", "downloading", "detecting", "encoding", "saving"];

export const stepRank = (step: string | null): number => STEP_ORDER.indexOf(step ?? "waiting");

export const handleWorkerEvent = async (id: string, token: string | null, raw: unknown): Promise<void> => {
  if (!z.string().uuid().safeParse(id).success || !verifyHmac("job", id, token)) throw forbidden("Bad job token.");
  const body = workerEvent.parse(raw);
  const [row] = await db.select().from(job).where(eq(job.id, id)).limit(1);
  if (!row) throw notFound();
  if (row.status !== "queued" && row.status !== "running") return;
  if (body.event === "progress") {
    const behind = stepRank(body.step) < stepRank(row.step) || (body.step === row.step && body.progress < row.progress);
    await db
      .update(job)
      .set(behind ? { status: "running", heartbeatAt: new Date() } : { status: "running", step: body.step, progress: body.progress, heartbeatAt: new Date() })
      .where(and(eq(job.id, id), inArray(job.status, ["queued", "running"])));
    return;
  }
  if (body.event === "failed") {
    console.error(`job ${id} failed: ${body.detail ?? body.error}`);
    await failJob(row, body.error);
    return;
  }
  const summary = await summarize(row);
  if (!summary) {
    await failJob(row, "The counting service finished but its results were missing. Your free time and any payment were returned. Please try again.");
    return;
  }
  const [done] = await db
    .update(job)
    .set({
      status: "done",
      step: null,
      progress: 1,
      summary,
      finishedAt: new Date(),
      width: body.width,
      height: body.height,
      heartbeatAt: new Date(),
    })
    .where(and(eq(job.id, id), inArray(job.status, ["queued", "running"])))
    .returning();
  if (!done) return;
  console.info(`job ${id} done in ${body.seconds ?? "?"}s (detect ${body.detectSeconds ?? "?"}s) for ${row.durationSeconds}s of video${body.details ? `, details ${body.details.answered}/${body.details.asked} for $${body.details.cost}` : ""}`);
  await track("count_finished", ownerOf2(done), { objects: body.objects, seconds: Math.round(body.seconds ?? 0) });
  await notifyDone(done);
};

export const patchCountInput = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  regions: z.array(z.unknown()).max(20).optional(),
  recordedAt: z.string().datetime({ offset: true }).nullable().optional(),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone.").nullable().optional(),
  notify: z.boolean().optional(),
  removed: z.array(z.string().max(100)).max(5000).optional(),
});

export const patchCount = async (actor: Actor, id: string, raw: unknown): Promise<JobRow> => {
  const input = patchCountInput.parse(raw);
  const row = await getJob(actor, id);
  const set: Partial<typeof job.$inferInsert> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.notify !== undefined) set.notify = input.notify;
  if (input.recordedAt !== undefined) set.recordedAt = input.recordedAt ? new Date(input.recordedAt) : null;
  if (input.timeZone !== undefined) set.timeZone = input.timeZone;
  if (input.regions !== undefined) {
    let regions: Region[];
    try {
      regions = parseRegions(input.regions);
    } catch (error) {
      throw badRequest(error instanceof Error ? error.message : "Check your lines and areas.");
    }
    set.regions = regions;
    if (input.removed === undefined) set.removed = [];
  }
  if (input.removed !== undefined) set.removed = [...new Set(input.removed)];
  if ((input.regions !== undefined || input.removed !== undefined) && row.status === "done") {
    const tracks = await loadTracks(row);
    if (tracks) set.summary = toSummary(computeCounts(tracks, regionsOf({ ...row, regions: set.regions ?? row.regions }), set.removed ?? removedOf(row)));
  }
  const [updated] = await db.update(job).set(set).where(eq(job.id, row.id)).returning();
  return updated;
};

export const setShare = async (actor: Actor, id: string, enabled: boolean): Promise<JobRow> => {
  const row = await getJob(actor, id);
  if (row.status !== "done") throw badRequest("You can share a count once it has finished.");
  const [updated] = await db
    .update(job)
    .set({ shareToken: enabled ? (row.shareToken ?? randomBytes(18).toString("base64url")) : null })
    .where(eq(job.id, row.id))
    .returning();
  if (enabled) await track("share_created", ownerOf(actor));
  return updated;
};

export const getShared = async (token: string): Promise<JobRow | null> => {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const [row] = await db.select().from(job).where(and(eq(job.shareToken, token), eq(job.status, "done"))).limit(1);
  return row ?? null;
};

export const deleteCount = async (actor: Actor, id: string): Promise<void> => {
  const row = await getJob(actor, id);
  if (row.status === "queued" || row.status === "running") throw conflict("Wait for this count to finish before deleting it.");
  await storage().deletePrefix(jobPrefix(row, row.id));
  await db.delete(job).where(eq(job.id, row.id));
};

export const refreshSummary = async (row: JobRow): Promise<JobRow> => {
  if (row.status !== "done") return row;
  const current = row.summary as CountSummary | null;
  if (current?.version === SUMMARY_VERSION) return row;
  try {
    const tracks = await loadTracks(row);
    if (!tracks) return row;
    const summary = toSummary(computeCounts(tracks, regionsOf(row), removedOf(row)));
    const [updated] = await db.update(job).set({ summary }).where(eq(job.id, row.id)).returning();
    return updated ?? row;
  } catch (error) {
    console.error("summary refresh failed", row.id, error);
    return row;
  }
};

export const listCounts = async (actor: Actor, cursor?: string | null, pageSize = 30) => {
  await recoverStale();
  const owner = ownerOf(actor);
  const where = cursor
    ? and(ownerFilter(owner), ne(job.status, "draft"), lt(job.createdAt, new Date(cursor)))
    : and(ownerFilter(owner), ne(job.status, "draft"));
  const rows = await db.select().from(job).where(where).orderBy(desc(job.createdAt)).limit(pageSize + 1);
  return {
    rows: await Promise.all(rows.slice(0, pageSize).map(refreshSummary)),
    nextCursor: rows.length > pageSize ? rows[pageSize - 1].createdAt.toISOString() : null,
  };
};

export const claimGuest = async (guestId: string, userId: string): Promise<string | null> => {
  await claimGuestVideos(guestId, userId);
  const rows = await db
    .update(job)
    .set({ userId, guestId: null })
    .where(and(eq(job.guestId, guestId), isNull(job.userId)))
    .returning();
  const draft = rows.filter((r) => r.status === "draft").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  return draft?.id ?? null;
};

export const throttle = async (key: string, seconds: number): Promise<boolean> => {
  const now = new Date();
  const rows = await db.execute(sql`
    insert into app_state (key, value, updated_at) values (${key}, ${now.toISOString()}, ${now})
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
    where app_state.updated_at < ${new Date(now.getTime() - seconds * 1000)}
    returning key
  `);
  return rows.rows.length > 0;
};

export const recoverStale = async (force = false): Promise<void> => {
  if (!force && !(await throttle("recover", 120))) return;
  const now = Date.now();
  const stale = await db
    .select()
    .from(job)
    .where(
      or(
        and(eq(job.status, "running"), lt(job.heartbeatAt, new Date(now - 10 * 60_000))),
        and(eq(job.status, "queued"), lt(job.heartbeatAt, new Date(now - 3 * 3600_000))),
      ),
    )
    .limit(20);
  for (const row of stale) {
    if (row.attempts < 2) {
      await db.update(job).set({ status: "queued", progress: 0, heartbeatAt: new Date() }).where(eq(job.id, row.id));
      await dispatch({ ...row, status: "queued" });
    } else {
      await failJob(row, "The count stopped responding twice, so we cancelled it. Your free time and any payment were returned. Please try again.");
    }
  }
};

export const cleanup = async (force = false): Promise<void> => {
  if (!force && !(await throttle("cleanup", 3600))) return;
  const now = new Date();
  const s = storage();
  const expired = await db
    .select()
    .from(job)
    .where(and(lt(job.expiresAt, now), isNull(job.mediaDeletedAt), inArray(job.status, ["done", "failed"])))
    .limit(200);
  for (const row of expired) {
    if (row.previewKey) await s.deletePrefix(row.previewKey);
    await db.update(job).set({ mediaDeletedAt: now }).where(eq(job.id, row.id));
  }
  const oldVideos = await db
    .select()
    .from(video)
    .where(and(ne(video.status, "deleted"), lt(video.createdAt, new Date(now.getTime() - RETENTION_DAYS * 86_400_000))))
    .limit(200);
  for (const v of oldVideos) {
    if (v.multipartId) await s.abortMultipart(v.objectKey, v.multipartId);
    await s.deletePrefix(v.objectKey.replace(/source$/, ""));
    await db.update(video).set({ status: "deleted", preview: null }).where(eq(video.id, v.id));
  }
  const guestCutoff = new Date(now.getTime() - GUEST_RETENTION_HOURS * 3600_000);
  const guestVideos = await db
    .select()
    .from(video)
    .where(and(isNull(video.userId), lt(video.createdAt, guestCutoff)))
    .limit(200);
  for (const v of guestVideos) {
    if (v.multipartId) await s.abortMultipart(v.objectKey, v.multipartId);
    await s.deletePrefix(v.objectKey.replace(/source$/, ""));
    await db.delete(job).where(eq(job.videoId, v.id));
    await db.delete(video).where(eq(video.id, v.id));
  }
  const stuck = await db
    .select()
    .from(video)
    .where(and(eq(video.status, "uploading"), lt(video.createdAt, new Date(now.getTime() - 24 * 3600_000))))
    .limit(200);
  for (const v of stuck) {
    if (v.multipartId) await s.abortMultipart(v.objectKey, v.multipartId);
    await db.update(video).set({ status: "deleted", multipartId: null }).where(eq(video.id, v.id));
  }
  await db.delete(job).where(and(eq(job.status, "draft"), lt(job.createdAt, new Date(now.getTime() - 30 * 86_400_000))));
  await pruneRateLimits();
  await db.execute(sql`delete from app_event where created_at < ${new Date(now.getTime() - 400 * 86_400_000)}`);
};

export const deleteUserData = async (userId: string): Promise<void> => {
  const s = storage();
  const videos = await db.select({ objectKey: video.objectKey }).from(video).where(eq(video.userId, userId));
  for (const v of videos) await s.deletePrefix(v.objectKey.replace(/source$/, ""));
  await s.deletePrefix(`u/${userId}/`);
};

export const countJson = async (row: JobRow, options: { urls?: boolean; locked?: boolean } = {}) => {
  const s = storage();
  const urls = options.urls && row.status === "done" && !options.locked;
  const mediaAvailable = !row.mediaDeletedAt;
  return {
    id: row.id,
    videoId: row.videoId,
    name: row.name,
    status: row.status,
    step: row.step,
    progress: row.progress,
    error: row.error,
    targets: row.prompts,
    classes: row.classes,
    model: row.model,
    view: viewOf(row.model, row.prompts),
    detail: row.detail,
    regions: regionsOf(row),
    removed: removedOf(row),
    durationSeconds: row.durationSeconds,
    trimStart: row.trimStart,
    trimEnd: row.trimEnd,
    recordedAt: row.recordedAt?.toISOString() ?? null,
    timeZone: row.timeZone,
    width: row.width,
    height: row.height,
    billing: row.billing,
    billableMinutes: row.billableTenths / 10,
    amountCents: row.billing === "pay" ? row.amountCents : null,
    refunded: Boolean(row.refundedAt),
    summary: options.locked ? null : row.summary,
    locked: Boolean(options.locked),
    notify: row.notify,
    shareToken: row.shareToken,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
    heartbeatAt: row.heartbeatAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    mediaDeleted: !mediaAvailable,
    posterUrl: row.status === "done" && row.posterKey ? await s.getUrl(row.posterKey, 6 * 3600) : null,
    previewUrl: urls && mediaAvailable && row.previewKey ? await s.getUrl(row.previewKey, 6 * 3600) : null,
    tracksUrl: urls && row.tracksKey ? `/api/v1/counts/${row.id}/tracks` : null,
  };
};

export type CountJson = Awaited<ReturnType<typeof countJson>>;

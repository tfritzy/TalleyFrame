import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import type { CountSummary } from "@/lib/core/counting";

export interface VideoPreview {
  key: string;
  targets?: string[];
  view?: "side" | "overhead";
  labels: string[];
  frames: { t: number; width: number; height: number; objectKey: string; boxes: { label: string; score: number; b: number[] }[] }[];
  tracks?: { id: number; label: number; t: number[]; b: number[] }[];
}

export const customer = pgTable("customer", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  plan: text("plan").notNull().default("free"),
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id"),
  subscriptionStatus: text("subscription_status"),
  periodStart: timestamp("period_start", { withTimezone: true }),
  periodEnd: timestamp("period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  extraTenths: integer("extra_tenths").notNull().default(0),
  billingInterval: text("billing_interval"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const video = pgTable(
  "video",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestId: text("guest_id"),
    objectKey: text("object_key").notNull(),
    multipartId: text("multipart_id"),
    filename: text("filename").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    contentType: text("content_type").notNull(),
    status: text("status").notNull().default("uploading"),
    error: text("error"),
    durationSeconds: doublePrecision("duration_seconds"),
    width: integer("width"),
    height: integer("height"),
    fps: doublePrecision("fps"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
    preview: jsonb("preview").$type<VideoPreview>(),
    previewAt: timestamp("preview_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readyAt: timestamp("ready_at", { withTimezone: true }),
  },
  (t) => [
    index("video_user_idx").on(t.userId, t.createdAt),
    index("video_guest_idx").on(t.guestId),
    index("video_status_idx").on(t.status, t.createdAt),
  ],
);

export const job = pgTable(
  "job",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestId: text("guest_id"),
    videoId: uuid("video_id").references(() => video.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    source: text("source").notNull().default("upload"),
    streamUrl: text("stream_url"),
    streamMinutes: integer("stream_minutes"),
    model: text("model").notNull(),
    classes: jsonb("classes").$type<string[]>().notNull().default([]),
    prompts: jsonb("prompts").$type<string[]>().notNull().default([]),
    detail: text("detail").notNull().default("standard"),
    regions: jsonb("regions").$type<unknown[]>().notNull().default([]),
    removed: jsonb("removed").$type<string[]>().notNull().default([]),
    status: text("status").notNull(),
    step: text("step"),
    progress: real("progress").notNull().default(0),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    durationSeconds: doublePrecision("duration_seconds"),
    trimStart: doublePrecision("trim_start").notNull().default(0),
    trimEnd: doublePrecision("trim_end"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
    timeZone: text("time_zone"),
    width: integer("width"),
    height: integer("height"),
    multiplier: real("multiplier").notNull().default(1),
    billableTenths: integer("billable_tenths").notNull().default(0),
    billing: text("billing"),
    planTenths: integer("plan_tenths").notNull().default(0),
    extraTenths: integer("extra_tenths").notNull().default(0),
    amountCents: integer("amount_cents"),
    stripeSessionId: text("stripe_session_id").unique(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    previewKey: text("preview_key"),
    posterKey: text("poster_key"),
    tracksKey: text("tracks_key"),
    summary: jsonb("summary").$type<CountSummary>(),
    notify: boolean("notify").notNull().default(true),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    shareToken: text("share_token").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    mediaDeletedAt: timestamp("media_deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("job_user_idx").on(t.userId, t.createdAt),
    index("job_guest_idx").on(t.guestId),
    index("job_status_idx").on(t.status, t.heartbeatAt),
    index("job_expires_idx").on(t.expiresAt),
  ],
);

export const stripeEvent = pgTable("stripe_event", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appEvent = pgTable(
  "app_event",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    guestId: text("guest_id"),
    props: jsonb("props").$type<Record<string, string | number | boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("app_event_name_idx").on(t.name, t.createdAt)],
);

export const appState = pgTable("app_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

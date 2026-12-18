import type { CountSummary, Region, Track } from "@/lib/core/counting";

export interface VideoInfo {
  id: string;
  filename: string;
  sizeBytes: number;
  status: "uploading" | "processing" | "ready" | "failed" | "deleted";
  error: string | null;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  recordedAt: string | null;
  createdAt: string;
  sourceUrl: string | null;
}

export interface PreviewBox {
  label: string;
  score: number;
  b: number[];
}

export interface PreviewFrame {
  t: number;
  width: number;
  height: number;
  boxes: PreviewBox[];
  url: string;
}

export interface PreviewResult {
  view: "side" | "overhead";
  labels: string[];
  frames: PreviewFrame[];
  tracks: Track[];
}

export type CountStatus = "draft" | "awaiting_payment" | "queued" | "running" | "done" | "failed" | "canceled";

export interface CountInfo {
  id: string;
  videoId: string | null;
  name: string;
  status: CountStatus;
  step: string | null;
  progress: number;
  error: string | null;
  targets: string[];
  classes: string[];
  model: "everyday" | "open";
  view: "side" | "overhead";
  detail: "standard" | "high";
  regions: Region[];
  removed: string[];
  durationSeconds: number | null;
  trimStart: number;
  trimEnd: number | null;
  recordedAt: string | null;
  timeZone: string | null;
  width: number | null;
  height: number | null;
  billing: "plan" | "pay" | null;
  billableMinutes: number;
  amountCents: number | null;
  refunded: boolean;
  summary: CountSummary | null;
  locked: boolean;
  notify: boolean;
  shareToken: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  heartbeatAt: string | null;
  expiresAt: string | null;
  mediaDeleted: boolean;
  posterUrl: string | null;
  previewUrl: string | null;
  tracksUrl: string | null;
}

export interface BillingInfo {
  plan: "free" | "starter" | "pro";
  interval: "month" | "year" | null;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  periodStart: string;
  periodEnd: string;
  includedMinutes: number;
  usedMinutes: number;
  remainingMinutes: number;
  extraMinutes: number;
  activeCounts: number;
  emailVerified: boolean;
}

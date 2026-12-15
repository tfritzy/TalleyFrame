export type ModelId = "everyday" | "broad" | "describe";
export type Detail = "standard" | "high";
export type PlanId = "free" | "starter" | "pro";
export type JobStatus = "awaiting_payment" | "queued" | "running" | "succeeded" | "failed" | "expired";
export type Direction = "in" | "out";
export type Point = [number, number];

export interface Plan {
  id: PlanId;
  name: string;
  price_cents: number;
  monthly_minutes: number;
  max_video_seconds: number;
  streams: boolean;
  max_stream_minutes: number;
  concurrent_jobs: number;
  retention_days: number;
  extra_minutes: boolean;
}

export interface MinutePack {
  id: string;
  minutes: number;
  price_cents: number;
}

export interface Multipliers {
  everyday: number;
  describe: number;
  broad_narrowed: number;
  broad_full: number;
  broad_narrow_max_types: number;
  detail_standard: number;
  detail_high: number;
}

export interface ModelInfo {
  id: ModelId;
  name: string;
  summary: string;
}

export interface PublicConfig {
  plans: Plan[];
  extra_minute_cents: number;
  minute_packs: MinutePack[];
  pay_per_video: {
    cents_per_minute: number;
    minimum_cents: number;
    max_video_seconds: number;
    retention_days: number;
  };
  multipliers: Multipliers;
  max_upload_bytes: number;
  models: ModelInfo[];
  billing_enabled: boolean;
}

export interface User {
  id: string;
  email: string;
  plan: PlanId;
}

export interface Balance {
  period_start: string;
  period_end: string | null;
  plan_minutes: number;
  plan_used_minutes: number;
  pack_minutes_left: number;
  packs_usable: boolean;
  available_minutes: number;
}

export interface Account {
  user: User;
  plan: PlanId;
  subscription_status: string | null;
  renews_at: string | null;
  has_billing: boolean;
  balance: Balance;
}

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface Upload {
  id: string;
  filename: string;
  size_bytes: number;
  status: "pending" | "ready" | "failed";
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
}

export interface CountSettings {
  model: ModelId;
  classes: string[];
  prompts: string[];
  detail: Detail;
}

export interface Quote {
  duration_seconds: number;
  multiplier: number;
  parts: { label: string; value: number }[];
  billable_minutes: number;
  pay_per_video_cents: number;
  account?: {
    plan: PlanId;
    available_minutes: number;
    enough: boolean;
    within_length_limit: boolean;
    max_video_seconds: number;
  };
  pay_per_video: { cents: number; within_length_limit: boolean };
}

export interface Region {
  id: string;
  kind: "line" | "zone";
  name: string;
  points: Point[];
}

export interface Job {
  id: string;
  name: string;
  source: "upload" | "stream";
  stream_url: string | null;
  stream_minutes: number | null;
  status: JobStatus;
  step: string | null;
  progress: number;
  message: string | null;
  settings: CountSettings;
  model_name: string;
  regions: Region[];
  duration_seconds: number | null;
  billable_minutes: number;
  multiplier: number;
  billing: "plan" | "payment";
  amount_cents: number | null;
  refunded: boolean;
  width: number | null;
  height: number | null;
  fps: number | null;
  summary: { objects: number; by_label: { label: string; count: number }[] } | null;
  created_at: string;
  finished_at: string | null;
  expires_at: string | null;
  urls: { video?: string; poster?: string; tracks?: string };
  owner?: boolean;
}

export interface TrackRecord {
  id: number;
  label: number;
  score: number;
  frames: number[];
  boxes: number[];
}

export interface TrackData {
  version: number;
  fps: number;
  frame_count: number;
  duration: number;
  width: number;
  height: number;
  box_scale: number;
  labels: string[];
  tracks: TrackRecord[];
}

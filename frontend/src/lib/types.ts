export interface Plan {
  id: string;
  name: string;
  price_usd_month: number;
  monthly_minutes: number;
  max_video_minutes: number;
  max_upload_mb: number;
  max_stream_minutes: number;
  concurrent_jobs: number;
  custom_prompts: boolean;
  retention_days: number;
  highlights: string[];
}

export interface DetailLevel {
  label: string;
  image_size: number;
  multiplier: number;
}

export interface SingleVideoConfig {
  cents_per_minute: number;
  minimum_cents: number;
  max_video_minutes: number;
  max_upload_mb: number;
  retention_days: number;
  enabled: boolean;
}

export interface AppConfig {
  app_name: string;
  support_email: string;
  billing_enabled: boolean;
  minute_packs_enabled: boolean;
  minute_pack: { minutes: number; price_usd: number };
  detail_levels: Record<string, DetailLevel>;
  single_video: SingleVideoConfig;
  plans: Plan[];
}

export interface Usage {
  period: string;
  used_seconds: number;
  reserved_seconds: number;
  limit_seconds: number;
  extra_seconds: number;
}

export interface Account {
  id: string;
  email: string;
  plan: Plan;
  subscription_status: string | null;
  current_period_end: string | null;
  has_billing_account: boolean;
  usage: Usage;
}

export interface ModelInfo {
  id: string;
  name: string;
  description: string;
  kind: "fixed" | "prompt";
  min_plan: string;
  minute_multiplier: number;
  narrow_max_classes: number;
  narrow_multiplier: number;
  class_count: number;
  default_classes: string[];
}

export interface JobOptions {
  classes: string[];
  prompts: string[];
  confidence: number;
  annotate: boolean;
  detail: string;
  multiplier: number;
  narrowed?: boolean;
  video_seconds?: number;
}

export interface ClassTotal {
  name: string;
  total: number;
  peak: number;
}

export interface JobResult {
  duration_seconds: number;
  frames_analyzed: number;
  source_fps: number;
  analyzed_fps: number;
  width: number;
  height: number;
  bucket_seconds: number;
  total_objects: number;
  classes: ClassTotal[];
  series: Record<string, { visible: number[]; arrivals: number[] }>;
  tracks_truncated: boolean;
  annotated_video: boolean;
}

export type JobStatus = "awaiting_payment" | "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface Job {
  id: string;
  status: JobStatus;
  stage: string | null;
  source_type: "upload" | "stream";
  source_name: string;
  model_id: string;
  model_name: string;
  options: JobOptions;
  progress: number;
  processed_seconds: number;
  estimated_seconds: number;
  queue_position: number | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
  has_video: boolean;
  has_thumbnail: boolean;
  has_tracks: boolean;
  has_source: boolean;
  billing: "plan" | "single";
  price_cents: number | null;
  refunded: boolean;
  top_classes?: ClassTotal[];
}

export type Point = [number, number];

export interface Region {
  id: string;
  name: string;
  type: "line" | "zone";
  points: Point[];
}

export type Anchor = "bottom" | "center";

export interface RegionConfig {
  anchor: Anchor;
  regions: Region[];
}

export interface JobDetail extends Job {
  result: JobResult | null;
  regions: RegionConfig;
}

export interface TrackRecord {
  id: number;
  c: number;
  f: number[];
  b: number[];
}

export interface TrackData {
  version: number;
  scale: number;
  width: number;
  height: number;
  classes: string[];
  frame_times: number[];
  tracks: TrackRecord[];
}

export interface LineCount {
  name: string;
  in: number;
  out: number;
}

export interface ZoneCount {
  name: string;
  entered: number;
  peak: number;
  avg_dwell_seconds: number;
}

export type RegionResult =
  | { id: string; name: string; type: "line"; counts: LineCount[] }
  | { id: string; name: string; type: "zone"; counts: ZoneCount[] };

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface Quote {
  video_seconds: number;
  multiplier: number;
  billable_minutes: number;
  price_cents: number;
  minimum_applied: boolean;
  model_name: string;
}

import type { ReactNode } from "react";
import type { JobStatus } from "../api/types";

export const Spinner = ({ large = false, label }: { large?: boolean; label?: string }) => (
  <span className={large ? "spinner spinner-lg" : "spinner"} role="status" aria-label={label ?? "Loading"} />
);

export const Loading = ({ label = "Loading" }: { label?: string }) => (
  <div className="loading-block">
    <Spinner large label={label} />
    <span>{label}…</span>
  </div>
);

type NoticeTone = "info" | "error" | "success" | "warning";

export const Notice = ({ tone = "info", children }: { tone?: NoticeTone; children: ReactNode }) => (
  <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
    <div>{children}</div>
  </div>
);

export const ProgressBar = ({ value, label }: { value: number; label: string }) => {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="progress-bar" style={{ width: `${pct}%` }} />
    </div>
  );
};

const STATUS_TEXT: Record<JobStatus, string> = {
  awaiting_payment: "Awaiting payment",
  queued: "Waiting to start",
  running: "Processing",
  succeeded: "Ready",
  failed: "Failed",
  expired: "Deleted",
};

export const StatusBadge = ({ status, progress }: { status: JobStatus; progress?: number }) => {
  const tone =
    status === "succeeded" ? "badge-success" : status === "failed" ? "badge-danger" : status === "running" ? "badge-accent" : "";
  const text = status === "running" && progress !== undefined ? `Processing ${Math.round(progress * 100)}%` : STATUS_TEXT[status];
  return <span className={`badge ${tone}`}>{text}</span>;
};

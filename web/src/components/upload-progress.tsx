"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, FileVideo, X } from "lucide-react";
import { cardClass } from "./ui";

interface Props {
  name: string;
  sent: number;
  total: number;
  estimate: boolean;
  error: string | null;
  onCancel: () => void;
  onRetry: () => void;
}

const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(bytes / 1024))} KB`;
};

const formatLeft = (seconds: number): string => {
  if (seconds < 60) return "Less than a minute left";
  if (seconds < 3600) {
    const m = Math.round(seconds / 60);
    return `${m} ${m === 1 ? "minute" : "minutes"} left`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h} h ${m} min left`;
};

const useTimeLeft = (sent: number, total: number): string | null => {
  const samples = useRef<{ t: number; bytes: number }[]>([]);
  const [left, setLeft] = useState<string | null>(null);
  useEffect(() => {
    const now = performance.now();
    const list = samples.current;
    list.push({ t: now, bytes: sent });
    while (list.length > 2 && now - list[0].t > 20_000) list.shift();
    const first = list[0];
    const elapsed = (now - first.t) / 1000;
    const rate = elapsed > 0 ? (sent - first.bytes) / elapsed : 0;
    setLeft(elapsed >= 3 && rate > 0 ? formatLeft(Math.max(0, total - sent) / rate) : null);
  }, [sent, total]);
  return left;
};

export const UploadProgress = ({ name, sent, total, estimate, error, onCancel, onRetry }: Props) => {
  const shown = Math.min(sent, total);
  const fraction = total > 0 ? shown / total : 0;
  const percent = Math.min(100, Math.floor(fraction * 100));
  const finishing = !error && total > 0 && sent >= total * 0.999;
  const left = useTimeLeft(sent, total);

  return (
    <div className={`${cardClass} px-4 py-3`}>
      <div className="flex items-center gap-3">
        {error ? (
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
        ) : (
          <FileVideo className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
        )}
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">{name}</p>
        {error ? (
          <button type="button" className="shrink-0 text-sm font-medium text-gray-900 underline" onClick={onRetry}>
            Try again
          </button>
        ) : (
          <button
            type="button"
            className="-mr-1 shrink-0 rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
            onClick={onCancel}
            aria-label="Cancel upload"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      ) : (
        <>
          <div
            className="mt-2.5 h-2 overflow-hidden rounded-full bg-gray-200"
            role="progressbar"
            aria-label={`Uploading ${name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className={`h-full rounded-full bg-accent transition-[width] duration-300 ${finishing ? "animate-pulse" : ""}`} style={{ width: `${finishing ? 100 : percent}%` }} />
          </div>
          <div className="tabular mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-gray-600">
            <span>
              {finishing
                ? "Finishing upload…"
                : `${formatBytes(shown)} of ${estimate ? "about " : ""}${formatBytes(total)} · ${percent}%`}
            </span>
            {!finishing && <span>{left ?? "Keep this page open"}</span>}
          </div>
        </>
      )}
    </div>
  );
};

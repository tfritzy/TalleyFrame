"use client";

import { useRef, useState, type DragEvent } from "react";
import { buttonClass } from "./ui";
import Link from "next/link";

interface Props {
  onFile: (file: File) => void;
  compact?: boolean;
  note?: string;
}

const ACCEPT = "video/*,.mp4,.mov,.m4v,.avi,.mkv,.webm,.mts,.m2ts,.3gp,.ts,.asf,.wmv,.flv,.mpg,.mpeg";

const recorderOnly = (file: File): boolean => /\.(dav|h264|h265|264|265)$/i.test(file.name);

const looksLikeVideo = (file: File): boolean =>
  file.type.startsWith("video/") || /\.(mp4|mov|m4v|avi|mkv|webm|mts|m2ts|3gp|wmv|flv|mpg|mpeg|ts|asf)$/i.test(file.name);

export const Dropzone = ({ onFile, compact = false, note = "Your first minute is free." }: Props) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (recorderOnly(file)) {
      setError(`${file.name} is a recorder file we can't read. Export the recording as MP4 from your recorder or its player, then upload that.`);
      return;
    }
    if (!looksLikeVideo(file)) {
      setError(`${file.name} doesn't look like a video. Choose an MP4, MOV or other video file.`);
      return;
    }
    setError(null);
    onFile(file);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    take(e.dataTransfer.files);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition-colors ${
          over ? "border-accent bg-accent-soft" : "border-gray-300 bg-white"
        } ${compact ? "gap-3 px-4 py-8" : "gap-4 px-6 py-8 sm:py-16"}`}
      >
        <svg viewBox="0 0 24 24" className="h-10 w-10 text-gray-400" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="5" width="13" height="14" rx="2" />
          <path d="M16 10l5-3v10l-5-3" strokeLinejoin="round" />
        </svg>
        <div>
          <button type="button" className={buttonClass("primary", "lg")} onClick={() => input.current?.click()}>
            Choose a video
          </button>
          <p className="mt-3 hidden text-sm text-gray-600 sm:block">or drop it here</p>
        </div>
        <p className="text-sm text-gray-500">MP4, MOV and most other video files.{note ? ` ${note}` : ""}</p>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a video"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};

const TIPS = (
  <ul className="mt-1.5 list-disc space-y-1 pl-5">
    <li>Mount the camera high, angled down at the scene, and keep it steady. Security cameras work well.</li>
    <li>Keep the whole road, path or doorway in view.</li>
    <li>Daylight works best. Night footage needs good lighting.</li>
    <li>Straight-down drone or aerial footage isn&apos;t supported.</li>
    <li>
      <Link href="/accuracy" className="text-accent hover:underline">
        See what counts well and what doesn&apos;t
      </Link>
    </li>
  </ul>
);

export const GoodCountTips = () => (
  <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
    <p className="font-medium text-gray-900">Get a good count</p>
    {TIPS}
  </div>
);

export const GoodCountTipsToggle = ({ open }: { open: boolean }) => (
  <details open={open || undefined} className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
    <summary className="cursor-pointer font-medium text-gray-900">Tips for a good count</summary>
    {TIPS}
  </details>
);

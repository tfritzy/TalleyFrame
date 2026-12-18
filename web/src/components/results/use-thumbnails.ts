"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Track, Tracks } from "@/lib/core/counting";

export interface ThumbRequest {
  key: string;
  t: number;
  trackId: number;
}

const waitFor = (v: HTMLVideoElement, event: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      v.removeEventListener(event, done);
      reject(new Error("timeout"));
    }, ms);
    const done = () => {
      clearTimeout(timer);
      v.removeEventListener(event, done);
      resolve();
    };
    v.addEventListener(event, done);
  });

const boxAt = (track: Track, t: number) => {
  let best = 0;
  for (let i = 1; i < track.t.length; i++) if (Math.abs(track.t[i] - t) < Math.abs(track.t[best] - t)) best = i;
  return { x: track.b[best * 4], y: track.b[best * 4 + 1], w: track.b[best * 4 + 2], h: track.b[best * 4 + 3] };
};

export const useThumbnails = (src: string | null, tracks: Tracks) => {
  const canvases = useRef(new Map<HTMLCanvasElement, ThumbRequest>());
  const drawn = useRef(new WeakSet<HTMLCanvasElement>());
  const video = useRef<HTMLVideoElement | null>(null);
  const busy = useRef(false);
  const byId = useMemo(() => new Map(tracks.tracks.map((t) => [t.id, t])), [tracks]);

  useEffect(
    () => () => {
      video.current?.remove();
      video.current = null;
    },
    [src],
  );

  const pump = useCallback(async () => {
    if (busy.current || !src) return;
    busy.current = true;
    try {
      if (!video.current) {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.preload = "auto";
        v.setAttribute("aria-hidden", "true");
        v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
        v.src = src;
        document.body.appendChild(v);
        video.current = v;
      }
      const v = video.current;
      if (v.readyState < 1) await waitFor(v, "loadedmetadata", 15000);
      for (;;) {
        const next = [...canvases.current.entries()].find(([c]) => !drawn.current.has(c));
        if (!next) break;
        const [canvas, req] = next;
        drawn.current.add(canvas);
        const track = byId.get(req.trackId);
        if (!track) continue;
        if (Math.abs(v.currentTime - req.t) > 0.02) {
          v.currentTime = req.t;
          await waitFor(v, "seeked", 5000);
        }
        const ctx = canvas.getContext("2d");
        if (!ctx || !v.videoWidth) continue;
        const b = boxAt(track, req.t);
        const W = v.videoWidth;
        const H = v.videoHeight;
        const side = Math.min(Math.min(W, H), Math.max(32, Math.max(b.w * W, b.h * H) * 1.3));
        const sx = Math.min(W - side, Math.max(0, (b.x + b.w / 2) * W - side / 2));
        const sy = Math.min(H - side, Math.max(0, (b.y + b.h / 2) * H - side / 2));
        ctx.drawImage(v, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
      }
    } catch {
      return;
    } finally {
      busy.current = false;
    }
  }, [src, byId]);

  return useCallback(
    (req: ThumbRequest) => (el: HTMLCanvasElement | null) => {
      if (!el) return;
      canvases.current.set(el, req);
      for (const c of canvases.current.keys()) if (!c.isConnected) canvases.current.delete(c);
      queueMicrotask(() => void pump());
    },
    [pump],
  );
};

import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { Point, Region } from "../api/types";
import { drawOverlay, hitBox, hitRegionEdge, hitVertex, type OverlayOptions } from "../lib/draw";
import { frameAt, type TrackIndex } from "../lib/tracks";

export interface Draft {
  kind: "line" | "zone";
  points: Point[];
}

interface PlayerProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  posterUrl?: string;
  width: number;
  height: number;
  index: TrackIndex | null;
  regions: Region[];
  activeRegionId: string | null;
  selectedTrack: number | null;
  showBoxes: boolean;
  showLabels: boolean;
  draft: Draft | null;
  onDraftPoint: (point: Point) => void;
  onSelectTrack: (id: number | null) => void;
  onSelectRegion: (id: string | null) => void;
  onMoveVertex: (regionId: string, vertex: number, point: Point) => void;
  onMoveEnd: () => void;
  onTogglePlay: () => void;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const Player = ({
  videoRef,
  videoUrl,
  posterUrl,
  width,
  height,
  index,
  regions,
  activeRegionId,
  selectedTrack,
  showBoxes,
  showLabels,
  draft,
  onDraftPoint,
  onSelectTrack,
  onSelectRegion,
  onMoveVertex,
  onMoveEnd,
  onTogglePlay,
}: PlayerProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<Point | null>(null);
  const dragRef = useRef<{ regionId: string; vertex: number; pointerId: number } | null>(null);
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const optionsRef = useRef<OverlayOptions>({
    showBoxes,
    showLabels,
    selectedTrack,
    regions,
    activeRegionId,
    draft: null,
  });
  const indexRef = useRef(index);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const idx = indexRef.current;
    const frame = idx && video ? frameAt(idx, video.currentTime) : 0;
    drawOverlay(ctx, idx, frame, optionsRef.current, window.devicePixelRatio || 1);
  }, [videoRef]);

  useEffect(() => {
    indexRef.current = index;
    optionsRef.current = {
      showBoxes,
      showLabels,
      selectedTrack,
      regions,
      activeRegionId,
      draft: draft ? { ...draft, hover: hoverRef.current } : null,
    };
    paint();
  }, [index, showBoxes, showLabels, selectedTrack, regions, activeRegionId, draft, paint]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = wrap.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    resize();
    return () => observer.disconnect();
  }, [paint]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let raf = 0;
    const loop = () => {
      paint();
      if (!video.paused && !video.ended) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    video.addEventListener("play", start);
    video.addEventListener("seeked", paint);
    video.addEventListener("timeupdate", paint);
    video.addEventListener("loadeddata", paint);
    return () => {
      cancelAnimationFrame(raf);
      video.removeEventListener("play", start);
      video.removeEventListener("seeked", paint);
      video.removeEventListener("timeupdate", paint);
      video.removeEventListener("loadeddata", paint);
    };
  }, [videoRef, paint]);

  const toPoint = (event: React.PointerEvent): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return [clamp01((event.clientX - rect.left) / rect.width), clamp01((event.clientY - rect.top) / rect.height)];
  };

  const size = () => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { w: rect.width, h: rect.height };
  };

  const touchRadius = (event: React.PointerEvent) => (event.pointerType === "touch" ? 22 : 12);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    downRef.current = { x: event.clientX, y: event.clientY };
    if (draft) return;
    const p = toPoint(event);
    const { w, h } = size();
    const hit = hitVertex(regions, p, w, h, touchRadius(event), activeRegionId);
    if (hit) {
      event.preventDefault();
      dragRef.current = { ...hit, pointerId: event.pointerId };
      canvasRef.current?.setPointerCapture(event.pointerId);
      onSelectRegion(hit.regionId);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      event.preventDefault();
      onMoveVertex(drag.regionId, drag.vertex, toPoint(event));
      return;
    }
    if (draft && event.pointerType === "mouse") {
      hoverRef.current = toPoint(event);
      optionsRef.current = { ...optionsRef.current, draft: { ...draft, hover: hoverRef.current } };
      paint();
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const down = downRef.current;
    downRef.current = null;
    if (dragRef.current) {
      dragRef.current = null;
      onMoveEnd();
      return;
    }
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 10) return;
    const p = toPoint(event);
    if (draft) {
      onDraftPoint(p);
      return;
    }
    const { w, h } = size();
    const edge = hitRegionEdge(regions, p, w, h, touchRadius(event) * 0.7);
    if (edge) {
      onSelectRegion(edge);
      return;
    }
    const track = index ? hitBox(index, frameAt(index, videoRef.current?.currentTime ?? 0), p) : null;
    if (track !== null) {
      onSelectTrack(track === selectedTrack ? null : track);
      return;
    }
    if (activeRegionId || selectedTrack !== null) {
      onSelectRegion(null);
      onSelectTrack(null);
      return;
    }
    onTogglePlay();
  };

  const onPointerLeave = () => {
    if (hoverRef.current) {
      hoverRef.current = null;
      if (draft) {
        optionsRef.current = { ...optionsRef.current, draft: { ...draft, hover: null } };
        paint();
      }
    }
  };

  const editing = Boolean(draft) || Boolean(activeRegionId);
  const frameStyle: React.CSSProperties & Record<"--ar", string> = { aspectRatio: `${width} / ${height}`, "--ar": String(width / height) };

  return (
    <div className="player-frame" ref={wrapRef} style={frameStyle}>
      <video
        ref={videoRef}
        className="player-video"
        src={videoUrl}
        poster={posterUrl}
        crossOrigin="anonymous"
        playsInline
        preload="auto"
      />
      <canvas
        ref={canvasRef}
        className={`player-canvas${draft ? " is-drawing" : ""}`}
        style={{ touchAction: editing ? "none" : "pan-y" }}
        aria-label="Video overlay. Select an outline to highlight that object."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          downRef.current = null;
        }}
        onPointerLeave={onPointerLeave}
      />
    </div>
  );
};

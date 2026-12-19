"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Pentagon, Slash } from "lucide-react";
import { MIN_TRACK_POINTS, lineCrossings, movingTracks, suggestLine, type LineRegion, type Region } from "@/lib/core/counting";
import { FREE_MONTHLY_MINUTES, MAX_COUNT_SECONDS, chargeFor, formatCents, formatDuration, formatMinutes, quote, type Detail } from "@/lib/core/plans";
import { countOf } from "@/lib/core/text";
import type { CameraView } from "@/lib/core/targets";
import { CATALOG_VALUES, DEFAULT_PRESET, type PickerPreset } from "@/lib/core/catalog";
import { authClient } from "@/lib/auth-client";
import { api, errorMessage, RequestError } from "@/lib/client/api";
import { clearPendingFile, peekPendingFile } from "@/lib/client/pending";
import type { BillingInfo, CountInfo, PreviewResult, VideoInfo } from "@/lib/client/types";
import { startUpload, type UploadHandle } from "@/lib/client/upload";
import { inspectVideo, keyFrameBefore, trimAndUpload, trimmedBytes, worthTrimming, type VideoFacts } from "@/lib/client/prepare";
import { AuthForm, type AuthMode } from "@/components/auth/auth-form";
import { Dialog } from "@/components/dialog";
import { Dropzone, GoodCountTipsToggle } from "@/components/dropzone";
import { RegionEditor, newArea, newLine, type OverlayBox } from "@/components/region-editor";
import { RegionList } from "@/components/region-list";
import { TargetPicker } from "@/components/target-picker";
import { TrimSlider } from "@/components/trim-slider";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

interface Props {
  providers: string[];
  draftId: string | null;
  retry: boolean;
  preset?: PickerPreset;
}

type View = { kind: "video" } | { kind: "frame"; index: number };

interface StartProblem {
  code: string;
  message: string;
}

const LARGE_CELLULAR_BYTES = 500 * 1024 * 1024;

const connectionType = (): string | null => {
  if (typeof navigator === "undefined") return null;
  const c: unknown = Reflect.get(navigator, "connection");
  if (c && typeof c === "object" && "type" in c && typeof c.type === "string") return c.type;
  return null;
};

const formatBytes = (bytes: number): string => {
  if (bytes <= 0) return "0 MB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const SCAN_KEY = CATALOG_VALUES.join("|");

const seenByLabel = (p: PreviewResult): Map<string, number> => {
  const seen = new Map<string, number>();
  for (const f of p.frames) {
    const inFrame = new Map<string, number>();
    for (const b of f.boxes) inFrame.set(b.label, (inFrame.get(b.label) ?? 0) + 1);
    for (const [label, n] of inFrame) seen.set(label, Math.max(seen.get(label) ?? 0, n));
  }
  const ids = new Map<string, Set<number>>();
  for (const t of p.tracks) {
    const label = p.labels[t.label];
    if (!label) continue;
    if (!ids.has(label)) ids.set(label, new Set());
    ids.get(label)?.add(t.id);
  }
  for (const [label, set] of ids) seen.set(label, Math.max(seen.get(label) ?? 0, set.size));
  return seen;
};

const onlyLabels = (p: PreviewResult, keep: string[]): PreviewResult => ({
  ...p,
  frames: p.frames.map((f) => ({ ...f, boxes: f.boxes.filter((b) => keep.includes(b.label)) })),
  tracks: p.tracks.filter((t) => keep.includes(p.labels[t.label] ?? "")),
});

const browserZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
};

const toLocalInput = (iso: string | null, timeZone?: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone ?? undefined,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
};

const fromLocalInput = (value: string): string | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const baseName = (filename: string): string => filename.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim().slice(0, 120);

const bestFrame = (frames: { boxes: unknown[] }[]): number => {
  let best = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].boxes.length > frames[best].boxes.length) best = i;
  return best;
};

export const NewCount = ({ providers, draftId, retry, preset = DEFAULT_PRESET }: Props) => {
  const router = useRouter();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data?.user);

  const [initial] = useState(() => {
    const f = peekPendingFile();
    if (!f) return null;
    return { file: f, url: URL.createObjectURL(f) };
  });
  const [file, setFile] = useState<File | null>(initial ? initial.file : null);
  const [localUrl, setLocalUrl] = useState<string | null>(initial?.url ?? null);
  const [cellularFile, setCellularFile] = useState<{ file: File; bytes: number } | null>(null);
  const [sendBytes, setSendBytes] = useState<{ bytes: number; estimate: boolean } | null>(null);
  const [streamedBytes, setStreamedBytes] = useState(0);
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const upload = useRef<UploadHandle | null>(null);
  const startedInitial = useRef(false);
  const [prep, setPrep] = useState<{ file: File; facts: VideoFacts; start: number; end: number; error?: string } | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [localOffset, setLocalOffset] = useState(0);
  const prepVideo = useRef<HTMLVideoElement>(null);

  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [mediaAspect, setMediaAspect] = useState<number | null>(null);
  const [targets, setTargets] = useState<string[]>(preset.selected);
  const [regions, setRegions] = useState<Region[]>(() => [newLine([])]);
  const [history, setHistory] = useState<Region[][]>([]);
  const regionsEdited = useRef(false);
  const [lineWarning, setLineWarning] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(140);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail>("standard");
  const [cameraView, setCameraView] = useState<CameraView>("side");
  const [trim, setTrim] = useState<{ start: number; end: number } | null>(null);
  const [recordedAt, setRecordedAt] = useState("");
  const [recordedFromFile, setRecordedFromFile] = useState(false);
  const [name, setName] = useState(() => (initial ? baseName(initial.file.name) : ""));
  const touched = useRef({ recordedAt: false, name: false });

  const [rawPreview, setPreview] = useState<PreviewResult | null>(null);
  const targetsTouched = useRef(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewSeq = useRef(0);
  const [view, setView] = useState<View>({ kind: "video" });
  const videoEl = useRef<HTMLVideoElement>(null);

  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<StartProblem | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-up");
  const [pendingBilling, setPendingBilling] = useState<"plan" | "pay">("plan");
  const draft = useRef<{ id: string; signature: string } | null>(null);
  const adopt = useRef<string | null>(null);
  const deletableDraft = useRef(false);
  const retried = useRef(false);
  const [resent, setResent] = useState(false);

  const applyVideo = useCallback((v: VideoInfo) => {
    setVideo(v);
    if (v.status !== "ready") return;
    if (v.durationSeconds) {
      const d = v.durationSeconds;
      setMediaDuration(d);
      setTrim((t) => t ?? { start: 0, end: d });
    }
    if (v.width && v.height) setMediaAspect(v.width / v.height);
    if (!touched.current.recordedAt && v.recordedAt) {
      setRecordedAt(toLocalInput(v.recordedAt));
      setRecordedFromFile(true);
    }
  }, []);

  const watchUpload = useCallback(
    (handle: UploadHandle, onFail?: (message: string) => void) => {
      upload.current = handle;
      handle.done
        .then((v) => {
          if (upload.current !== handle) return;
          if (v.status === "failed") {
            setUploadError(v.error ?? "We couldn't read this video. Try exporting it as MP4.");
            return;
          }
          applyVideo(v);
        })
        .catch((error: unknown) => {
          if (upload.current !== handle) return;
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (onFail) onFail(errorMessage(error));
          else setUploadError(errorMessage(error));
        });
    },
    [applyVideo],
  );

  const sendFile = useCallback(
    (f: File) => {
      setLocalOffset(0);
      setSendBytes({ bytes: f.size, estimate: false });
      watchUpload(startUpload(f, setProgress));
    },
    [watchUpload],
  );

  const sendPrepared = useCallback(
    (chosen: { file: File; facts: VideoFacts; start: number; end: number }) => {
      const length = chosen.end - chosen.start;
      setPrep(null);
      setProgress(0);
      setUploadError(null);
      setLocalOffset(chosen.start);
      setMediaDuration(length);
      setTrim({ start: 0, end: length });
      setMediaAspect(chosen.facts.width / chosen.facts.height);
      setSendBytes({ bytes: trimmedBytes(length, chosen.facts), estimate: true });
      setStreamedBytes(0);
      watchUpload(trimAndUpload(chosen.file, chosen.facts, chosen.start, chosen.end, setProgress, setStreamedBytes), (message) => {
        upload.current = null;
        setLocalOffset(0);
        setMediaDuration(null);
        setTrim(null);
        setPrep({ ...chosen, error: message });
      });
    },
    [watchUpload],
  );

  const routeFile = useCallback(
    async (f: File, force = false) => {
      setInspecting(true);
      const facts = await inspectVideo(f);
      setInspecting(false);
      if (facts && worthTrimming(facts)) {
        setPrep({ file: f, facts, start: 0, end: facts.duration });
        return;
      }
      if (!force && f.size > LARGE_CELLULAR_BYTES && connectionType() === "cellular") {
        setCellularFile({ file: f, bytes: f.size });
        return;
      }
      setCellularFile(null);
      sendFile(f);
    },
    [sendFile],
  );

  const uploadChosen = async (chosen: { file: File; facts: VideoFacts; start: number; end: number }) => {
    if (chosen.start <= 0 && chosen.end >= chosen.facts.duration - 0.5) {
      setPrep(null);
      sendFile(chosen.file);
      return;
    }
    const start = await keyFrameBefore(chosen.file, chosen.start);
    sendPrepared({ ...chosen, start });
  };


  const beginUpload = (f: File, force = false) => {
    setCellularFile(null);
    setSendBytes(null);
    setFile(f);
    setLocalUrl(URL.createObjectURL(f));
    setVideo(null);
    setPreview(null);
    setView({ kind: "video" });
    setTrim(null);
    setMediaDuration(null);
    setMediaAspect(null);
    setUploadError(null);
    setProgress(0);
    if (!touched.current.name) setName(baseName(f.name));
    void routeFile(f, force);
  };

  useEffect(() => {
    if (startedInitial.current || !initial) return;
    startedInitial.current = true;
    clearPendingFile();
    void routeFile(initial.file);
  }, [initial, routeFile]);

  useEffect(() => {
    if (!draftId) return;
    let cancelled = false;
    (async () => {
      try {
        const { count } = await api<{ count: CountInfo }>(`/api/v1/counts/${draftId}`);
        if (cancelled || !count.videoId) return;
        if (count.status !== "draft" && count.status !== "awaiting_payment" && count.status !== "failed") {
          router.replace(`/app/counts/${count.id}`);
          return;
        }
        const reusable = count.status === "draft";
        deletableDraft.current = reusable;
        adopt.current = reusable ? count.id : null;
        const { video: v } = await api<{ video: VideoInfo }>(`/api/v1/videos/${count.videoId}`);
        if (cancelled) return;
        draft.current = null;
        setVideo(v);
        setLocalUrl(v.sourceUrl);
        if (v.width && v.height) setMediaAspect(v.width / v.height);
        targetsTouched.current = true;
        setTargets(count.targets);
        setRegions(count.regions);
        setDetail(count.detail);
        setCameraView(count.view);
        setName(count.name);
        touched.current = { recordedAt: true, name: true };
        setRecordedAt(toLocalInput(count.recordedAt, count.timeZone));
        const duration = v.durationSeconds ?? count.durationSeconds ?? 0;
        setMediaDuration(duration);
        setTrim({ start: count.trimStart, end: count.trimEnd ?? duration });
      } catch (error) {
        if (!cancelled) setUploadError(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId, router]);

  const [billingState, setBilling] = useState<BillingInfo | null>(null);
  const billing = signedIn ? billingState : null;
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api<BillingInfo>("/api/v1/billing").then(
      (b) => {
        if (!cancelled) setBilling(b);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  useEffect(() => {
    const uploading = file !== null && video === null && uploadError === null && prep === null;
    if (!uploading) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [file, video, uploadError, prep]);

  const ready = video?.status === "ready";
  const targetKey = SCAN_KEY;
  const readyVideoId = ready ? video.id : null;

  useEffect(() => {
    if (!readyVideoId || !targetKey) return;
    const list = targetKey.split("|");
    const seq = ++previewSeq.current;
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const result = await api<PreviewResult>(`/api/v1/videos/${readyVideoId}/preview`, { method: "POST", json: { targets: list } });
        if (seq !== previewSeq.current) return;
        setPreview(result);
        setCameraView(result.view);
        const seen = seenByLabel(result);
        const count = (v: string) => seen.get(v) ?? 0;
        const inView = (values: string[]) => values.filter((v) => count(v) > 0);
        const found = [
          inView(preset.selected),
          inView(preset.featured),
          inView(CATALOG_VALUES)
            .sort((a, b) => count(b) - count(a))
            .slice(0, 3),
        ].find((hits) => hits.length > 0);
        if (!targetsTouched.current && found) setTargets(found);
        const placed = regionsEdited.current ? null : suggestLine(result.tracks ?? []);
        if (placed) setRegions((rs) => (rs.length === 1 && rs[0].kind === "line" ? [{ ...rs[0], a: placed.a, b: placed.b }] : rs));
        if (result.frames.length > 0) setView({ kind: "frame", index: bestFrame(result.frames) });
      } catch (error) {
        if (seq === previewSeq.current) setPreviewError(errorMessage(error));
      } finally {
        if (seq === previewSeq.current) setPreviewLoading(false);
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [readyVideoId, targetKey, preset.featured, preset.selected]);

  const duration = mediaDuration ?? 0;
  const aspect = mediaAspect ?? 16 / 9;
  const span = trim ? Math.max(0, trim.end - trim.start) : duration;
  const preview = useMemo(() => (rawPreview ? onlyLabels(rawPreview, targets) : rawPreview), [rawPreview, targets]);
  const seenCounts = useMemo(() => (rawPreview ? seenByLabel(rawPreview) : null), [rawPreview]);
  const currentFrame = view.kind === "frame" ? preview?.frames[view.index] : undefined;
  const boxes: OverlayBox[] = (currentFrame?.boxes ?? []).map((b) => ({ x: b.b[0], y: b.b[1], w: b.b[2], h: b.b[3], label: b.label }));
  const totalFound = preview?.frames.reduce((n, f) => n + f.boxes.length, 0) ?? 0;
  const foundBoxes = preview?.frames.flatMap((f) => f.boxes) ?? [];
  const smallObjects = foundBoxes.length >= 3 && foundBoxes.filter((b) => b.b[3] < 0.05).length >= foundBoxes.length / 2;

  const sampleTracks = preview?.tracks ?? [];
  const movingCount = movingTracks(sampleTracks).length;
  const lineChecks = regions
    .filter((r): r is LineRegion => r.kind === "line")
    .map((line) => {
      const byLabel = new Map<string, number>();
      for (const track of sampleTracks.filter((t) => t.t.length >= MIN_TRACK_POINTS)) {
        const n = lineCrossings(line, track).length;
        if (n === 0) continue;
        const label = preview?.labels[track.label] ?? "thing";
        byLabel.set(label, (byLabel.get(label) ?? 0) + n);
      }
      const crossed = [...byLabel.values()].reduce((a, b) => a + b, 0);
      const text = [...byLabel.entries()].map(([label, n]) => countOf(n, label)).join(" and ");
      return { line, crossed, text };
    });
  const missedLines = movingCount > 0 ? lineChecks.filter((c) => c.crossed === 0) : [];

  const changeRegions = (next: Region[], commit: Region[] | null) => {
    regionsEdited.current = true;
    setLineWarning(false);
    if (commit) setHistory((h) => [...h.slice(-49), commit]);
    setRegions(next);
  };
  const editRegions = (next: Region[]) => {
    regionsEdited.current = true;
    setLineWarning(false);
    setHistory((h) => [...h.slice(-49), regions]);
    setRegions(next);
  };
  const undo = () => {
    if (history.length === 0) return;
    regionsEdited.current = true;
    setLineWarning(false);
    setRegions(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };
  const placeLines = () => {
    const placed = suggestLine(sampleTracks);
    if (!placed) return;
    const missed = new Set(missedLines.map((c) => c.line.id));
    const target = missed.size > 0 ? missed : new Set([lineChecks[0]?.line.id]);
    editRegions(regions.map((r) => (r.kind === "line" && target.has(r.id) ? { ...r, a: placed.a, b: placed.b } : r)));
  };
  const addLine = () => {
    const line = newLine(regions);
    editRegions([...regions, line]);
    setSelectedId(line.id);
  };
  const addArea = () => {
    const area = newArea(regions);
    editRegions([...regions, area]);
    setSelectedId(area.id);
  };
  const removeSelected = () => {
    if (!selectedId) return;
    editRegions(regions.filter((r) => r.id !== selectedId));
    setSelectedId(null);
  };

  const onTrim = (start: number, end: number, moved: "start" | "end") => {
    setTrim({ start, end });
    setProblem(null);
    setView({ kind: "video" });
    const el = videoEl.current;
    if (el) el.currentTime = localOffset + (moved === "start" ? start : end);
  };

  const unlimited = billing?.unlimited ?? false;
  const remaining = billing ? billing.remainingMinutes + billing.extraMinutes : FREE_MONTHLY_MINUTES;
  const q = quote(Math.max(1, span), detail);
  const tooLong = span > MAX_COUNT_SECONDS + 0.5;
  const coversAll = unlimited || q.billableMinutes <= remaining + 1e-9;
  const charge = coversAll
    ? { freeTenths: q.billableTenths, paidTenths: 0, cents: 0 }
    : chargeFor(q.billableTenths, Math.round((billing ? billing.remainingMinutes : FREE_MONTHLY_MINUTES) * 10));
  const needsPay = charge.cents > 0;
  const freeSeconds = Math.floor(((charge.freeTenths / 10) * 60) / q.multiplier);

  const signature = JSON.stringify({
    videoId: video?.id,
    name: name.trim(),
    targets,
    detail,
    cameraView,
    regions,
    trim,
    recordedAt: fromLocalInput(recordedAt),
  });

  useEffect(() => {
    if (!adopt.current || !trim || !video) return;
    draft.current = { id: adopt.current, signature };
    adopt.current = null;
  }, [signature, trim, video]);

  const ensureDraft = async (): Promise<string> => {
    if (draft.current && draft.current.signature === signature) return draft.current.id;
    if (!video || !trim) throw new Error("Wait for the video to finish uploading.");
    const old = draft.current?.id ?? (draftId && deletableDraft.current ? draftId : null);
    const { count } = await api<{ count: CountInfo }>("/api/v1/counts", {
      method: "POST",
      json: {
        videoId: video.id,
        name: name.trim() || undefined,
        targets,
        detail,
        view: cameraView,
        regions,
        trimStart: trim.start,
        trimEnd: trim.end >= duration - 0.01 ? null : trim.end,
        recordedAt: fromLocalInput(recordedAt),
        timeZone: recordedAt ? browserZone() : null,
      },
    });
    draft.current = { id: count.id, signature };
    deletableDraft.current = false;
    window.history.replaceState(window.history.state, "", `/new?draft=${count.id}`);
    if (old && old !== count.id) api(`/api/v1/counts/${old}`, { method: "DELETE" }).catch(() => undefined);
    return count.id;
  };

  const start = async (choice: "plan" | "pay") => {
    setProblem(null);
    setStarting(true);
    try {
      const id = await ensureDraft();
      if (!signedIn) {
        setPendingBilling(choice);
        setAuthOpen(true);
        setStarting(false);
        return;
      }
      const result = await api<{ count: CountInfo; checkoutUrl: string | null }>(`/api/v1/counts/${id}/start`, {
        method: "POST",
        json: { billing: choice },
      });
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      router.push(`/app/counts/${id}`);
    } catch (error) {
      setStarting(false);
      if (error instanceof RequestError) {
        setProblem({ code: error.code, message: error.message });
        if (error.status === 402 && signedIn) api<BillingInfo>("/api/v1/billing").then(setBilling, () => undefined);
      } else {
        setProblem({ code: "error", message: errorMessage(error) });
      }
    }
  };

  const retryStart = useEffectEvent(() => {
    if (retried.current || !draft.current) return;
    retried.current = true;
    start(needsPay ? "pay" : "plan");
  });

  useEffect(() => {
    if (retry && ready && billing) retryStart();
  }, [retry, ready, billing, signature]);

  const resendVerification = async () => {
    const email = session.data?.user.email;
    if (!email) return;
    await authClient.sendVerificationEmail({ email, callbackURL: "/new" });
    setResent(true);
  };

  const reset = () => {
    setSendBytes(null);
    upload.current?.cancel();
    upload.current = null;
    setPrep(null);
    setLocalOffset(0);
    if (localUrl && file) URL.revokeObjectURL(localUrl);
    setFile(null);
    setLocalUrl(null);
    setVideo(null);
    setPreview(null);
    setUploadError(null);
    setProblem(null);
    draft.current = null;
    touched.current = { recordedAt: false, name: false };
    setRecordedAt("");
    setRecordedFromFile(false);
    setName("");
    if (draftId) router.replace("/new");
    else window.history.replaceState(window.history.state, "", "/new");
  };

  const hasMedia = localUrl !== null || video !== null;
  const transferring = file !== null && !prep && !cellularFile && video?.status !== "ready" && !uploadError;

  useEffect(() => {
    if (!transferring || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const acquire = async () => {
      if (!active || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };
    const onVisible = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [transferring]);
  const uploadSize = (() => {
    if (video?.status === "ready") return formatBytes(video.sizeBytes);
    if (sendBytes) return `${sendBytes.estimate ? "About " : ""}${formatBytes(sendBytes.bytes)}`;
    return file ? formatBytes(file.size) : "";
  })();

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBarHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMedia]);

  if (cellularFile) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10 sm:py-16">
        <h1 className="text-2xl font-semibold tracking-tight">Upload over mobile data?</h1>
        <p className="tabular mt-3 text-gray-700">
          {cellularFile.file.name} · {formatBytes(cellularFile.bytes)} to upload
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button type="button" className={buttonClass("primary", "lg")} onClick={() => beginUpload(cellularFile.file, true)}>
            Upload anyway
          </button>
          <button type="button" className={buttonClass("secondary", "lg")} onClick={() => {
              setCellularFile(null);
              reset();
            }}>
            Choose another video
          </button>
        </div>
      </div>
    );
  }

  if (prep && localUrl) {
    const length = prep.end - prep.start;
    const seek = (t: number) => {
      const el = prepVideo.current;
      if (el) el.currentTime = t;
    };
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <h1 className="text-2xl font-semibold tracking-tight">Choose what to upload</h1>
        <p className="tabular mt-1 text-sm text-gray-600">
          {prep.file.name} · {formatDuration(prep.facts.duration)} · {formatBytes(prep.file.size)}
        </p>
        {prep.error && (
          <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {prep.error}
          </p>
        )}
        <div className="mt-5 overflow-hidden rounded-lg bg-gray-900" style={{ aspectRatio: String(prep.facts.width / prep.facts.height) }}>
          <video ref={prepVideo} src={`${localUrl}#t=0.1`} className="h-full w-full object-contain" muted playsInline controls preload="metadata" />
        </div>
        <div className="mt-4 space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <p className="tabular text-sm text-gray-700">
              {formatDuration(prep.start)} to {formatDuration(prep.end)}
            </p>
            <p className="tabular text-sm text-gray-500">About {formatBytes(trimmedBytes(length, prep.facts))}</p>
          </div>
          <TrimSlider
            duration={prep.facts.duration}
            start={prep.start}
            end={prep.end}
            onChange={(start, end, moved) => {
              setPrep({ ...prep, start, end, error: undefined });
              seek(moved === "start" ? start : end);
            }}
          />
        </div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="button" className={buttonClass("primary", "lg")} onClick={() => void uploadChosen(prep)}>
            Upload {formatDuration(length)}
          </button>
          <button type="button" className={buttonClass("secondary", "lg")} onClick={() => { const f = prep.file; setPrep(null); sendFile(f); }}>
            Upload original
          </button>
          <button type="button" className={buttonClass("ghost", "lg")} onClick={reset}>
            Choose another video
          </button>
        </div>
      </div>
    );
  }

  if (inspecting && !video) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-gray-600" aria-live="polite">
        Loading…
      </div>
    );
  }

  if (!hasMedia && !draftId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Count a video</h1>
        <p className="mt-2 text-gray-700">Choose a video to get started. You&apos;ll pick what to count and see a preview before anything runs.</p>
        <div className="mt-6 space-y-4">
          <Dropzone
            onFile={(f) => beginUpload(f)}
            note={session.isPending ? "" : signedIn ? (billing ? (unlimited ? "" : remaining > 0 ? `${formatMinutes(remaining)} free this month.` : "Free hour used this month. $2 per hour of video.") : "") : undefined}
          />
          <p className="text-sm text-gray-600">
            Drone, moving-camera and low-resolution videos don&apos;t count well, and neither do people on thermal cameras.{" "}
            <Link href="/benchmark" className="link">
              See how accurate it is on test videos
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const uploading = !ready && !uploadError;
  const percent = Math.round(progress * 100);
  const sentText = (() => {
    if (!sendBytes) return "";
    const sent = sendBytes.estimate ? streamedBytes : progress * sendBytes.bytes;
    return ` · ${formatBytes(sent)} of ${sendBytes.estimate ? "about " : ""}${formatBytes(sendBytes.bytes)}`;
  })();

  const summaryLine = (() => {
    if (!ready || !trim) return uploading ? `Uploading ${percent}%${sentText}` : "";
    const length = `${formatDuration(span)} of video`;
    if (tooLong) return `${length}. A count can cover up to 24 hours. Choose a shorter part.`;
    if (needsPay) return `${length} · ${formatCents(charge.cents)}`;
    if (unlimited) return `${length} · Free`;
    return `${length} · Free, uses ${formatMinutes(q.billableMinutes)} of your ${formatMinutes(remaining)} this month`;
  })();

  const limitNote = (() => {
    if (!ready || !trim || !needsPay || tooLong) return null;
    if (charge.freeTenths > 0) return `${formatMinutes(charge.freeTenths / 10)} free, then $2 per hour`;
    return "Free hour used this month · $2 per hour";
  })();

  const mainChoice: "plan" | "pay" = needsPay ? "pay" : "plan";
  const freePart = trim && freeSeconds >= 60 ? { start: trim.start, end: Math.min(trim.end, trim.start + freeSeconds) } : null;
  const mainLabel = !ready
    ? uploadError
      ? "Upload failed"
      : `Uploading… ${percent}%`
    : starting
      ? "Starting…"
      : needsPay
        ? `Pay ${formatCents(charge.cents)} and start`
        : "Start count";
  const onStartClick = () => {
    if (missedLines.length > 0 && !lineWarning) {
      setLineWarning(true);
      return;
    }
    start(mainChoice);
  };
  const canStart = ready && trim !== null && targets.length > 0 && !starting && !tooLong;

  return (
    <div style={{ paddingBottom: barHeight + 24 }}>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Set up your count</h1>
            <p className="mt-1 truncate text-sm text-gray-600">
              {file ? `${file.name} · ${uploadSize}` : video ? video.filename : ""}
              {duration > 0 ? ` · ${formatDuration(duration)}` : ""}
            </p>
          </div>
          <button type="button" className={buttonClass("ghost", "sm")} onClick={reset}>
            Use a different video
          </button>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-8 lg:gap-y-3">
          <section aria-labelledby="where-heading" className="order-1 min-w-0 space-y-3 lg:col-start-1 lg:row-start-1">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="where-heading" className="text-base font-semibold">
                Where to count
              </h2>
              <p className="text-sm text-gray-600">{regions.length === 0 ? "Counting everything in view" : `${regions.length} ${regions.length === 1 ? "line or area" : "lines and areas"}`}</p>
            </div>

            <div className="overflow-hidden rounded-lg border border-gray-200 bg-gray-900">
              <RegionEditor aspect={aspect} regions={regions} onChange={changeRegions} selectedId={selectedId} onSelect={setSelectedId} boxes={boxes}>
                {currentFrame ? (
                  <img src={currentFrame.url} alt="A frame from your video with the objects we found boxed" className="h-full w-full object-contain" />
                ) : localUrl ? (
                  <video
                    ref={videoEl}
                    src={`${localUrl}#t=${(localOffset + 0.1).toFixed(2)}`}
                    className="h-full w-full object-contain"
                    muted
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      if (el.videoWidth && el.videoHeight && !mediaAspect) setMediaAspect(el.videoWidth / el.videoHeight);
                      if (Number.isFinite(el.duration) && !mediaDuration) setMediaDuration(el.duration);
                    }}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-sm text-gray-300">Loading video…</div>
                )}
              </RegionEditor>
            </div>

            {currentFrame && (
              <p className="text-sm text-gray-600">
                {currentFrame.boxes.length > 0 ? `Detections at ${formatDuration(currentFrame.t)} · ` : ""}
                <button type="button" className="link" onClick={() => setView({ kind: "video" })}>
                  Show video
                </button>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={buttonClass("secondary", "sm")} onClick={addLine}>
                <Slash className="h-4 w-4" aria-hidden="true" />
                Add line
              </button>
              <button type="button" className={buttonClass("secondary", "sm")} onClick={addArea}>
                <Pentagon className="h-4 w-4" aria-hidden="true" />
                Add area
              </button>
              <button type="button" className={buttonClass("ghost", "sm")} onClick={undo} disabled={history.length === 0}>
                Undo
              </button>
              {selectedId && (
                <button type="button" className={buttonClass("ghost", "sm", "text-red-700 hover:bg-red-50")} onClick={removeSelected}>
                  Delete
                </button>
              )}
            </div>
            <p className="text-sm text-gray-600">
              Drag the ends of a line so it crosses the road, path or doorway. Everything that crosses it is counted, in each direction. Use an
              area to count what goes into a space, like a parking lot.
            </p>

            <div aria-live="polite" className="text-sm">
              {!ready && !uploadError && <p className="text-gray-600">You can set things up while the video uploads. Keep this page open.</p>}
              {ready && previewLoading && <p className="text-gray-600">Checking a few frames for what you picked…</p>}
              {ready && !previewLoading && previewError && <p className="text-amber-800">{previewError}</p>}
              {ready && !previewLoading && preview && movingCount > 0 && missedLines.length === 0 && lineChecks.length > 0 && (
                <p className="text-gray-700">
                  {lineChecks.length === 1
                    ? `In a few seconds sampled from the video, ${lineChecks[0].text} crossed ${lineChecks[0].line.name}.`
                    : `In a few seconds sampled from the video: ${lineChecks.map((c) => `${c.crossed} crossed ${c.line.name}`).join(", ")}.`}
                </p>
              )}
              {ready && !previewLoading && preview && missedLines.length > 0 && (
                <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  <p>
                    {`${countOf(movingCount, "thing")} moved in a few seconds sampled from the video, but none crossed ${missedLines.map((c) => c.line.name).join(" or ")}. Drag the line across their path.`}
                  </p>
                  <button type="button" className="mt-1 font-medium underline" onClick={placeLines}>
                    Place the line for me
                  </button>
                </div>
              )}
              {ready && !previewLoading && preview && totalFound === 0 && sampleTracks.length === 0 && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  {"We didn't find anything you picked in these frames. Check what to count, or turn on Small or distant objects if they're far from the camera."}
                </p>
              )}
            </div>

          </section>

          <div className="order-3 min-w-0 space-y-3 lg:col-start-1 lg:row-start-2">
            <RegionList regions={regions} selectedId={selectedId} onSelect={setSelectedId} onChange={editRegions} aspect={aspect} />

            {ready && !previewLoading && preview && <GoodCountTipsToggle open={(totalFound === 0 && sampleTracks.length === 0) || smallObjects} />}

            {duration > 0 && trim && (
              <div className="space-y-2 pt-2">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-semibold">Part of the video to count</h2>
                  <p className="tabular text-sm text-gray-700">
                    {formatDuration(trim.start)} to {formatDuration(trim.end)}
                  </p>
                </div>
                <TrimSlider duration={duration} start={trim.start} end={trim.end} onChange={onTrim} />
                {(trim.start > 0 || trim.end < duration - 0.01) && (
                  <button type="button" className="text-sm link" onClick={() => setTrim({ start: 0, end: duration })}>
                    Count the whole video
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:space-y-7">
            <section aria-labelledby="what-heading" className="order-2 space-y-3">
              <h2 id="what-heading" className="text-base font-semibold">
                What to count
              </h2>
              <TargetPicker
                value={targets}
                featured={preset.featured}
                seen={seenCounts}
                onChange={(v) => {
                  targetsTouched.current = true;
                  setTargets(v);
                  setProblem(null);
                }}
              />
              {targets.length === 0 && <p className="text-sm text-red-700">Pick at least one thing to count.</p>}
            </section>

            <section className="order-4 space-y-2">
              <label
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${detail === "high" ? "border-accent bg-accent-soft" : "border-gray-200 bg-white hover:bg-gray-50"}`}
              >
                <input
                  type="checkbox"
                  checked={detail === "high"}
                  onChange={(e) => {
                    setDetail(e.target.checked ? "high" : "standard");
                    setProblem(null);
                  }}
                  className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-900">Small or distant objects</span>
                  <span className="block text-sm text-gray-600">3× the length</span>
                </span>
              </label>
              {smallObjects && detail !== "high" && (
                <p className="text-sm text-gray-700">Most of what we found in the sample is small in the frame. This option will likely catch more of it.</p>
              )}
            </section>

            <details className="group order-5 rounded-lg border border-gray-200" open={recordedFromFile || undefined}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <span className="font-medium text-gray-900">Name and recording time</span>
                <span className="text-gray-500 group-open:hidden">Optional</span>
              </summary>
              <div className="space-y-4 border-t border-gray-200 p-3">
              <div className="space-y-1.5">
                <label htmlFor="recorded-at" className={labelClass}>
                  When did the recording start?
                </label>
                <input
                  id="recorded-at"
                  type="datetime-local"
                  step={1}
                  className={inputClass}
                  value={recordedAt}
                  onChange={(e) => {
                    touched.current.recordedAt = true;
                    setRecordedFromFile(false);
                    setRecordedAt(e.target.value);
                  }}
                />
                <p className="text-sm text-gray-600">
                  {recordedFromFile
                    ? "Filled in from the video file. Check that it's right."
                    : "Optional. Add it to see results by time of day, like busiest hour."}
                </p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="count-name" className={labelClass}>
                  Name
                </label>
                <input
                  id="count-name"
                  className={inputClass}
                  value={name}
                  maxLength={120}
                  placeholder="Main St at 5th Ave"
                  onChange={(e) => {
                    touched.current.name = true;
                    setName(e.target.value);
                  }}
                />
              </div>
              </div>
            </details>
          </div>
        </div>
      </div>

      <div ref={barRef} className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3">
          {uploadError && (
            <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
              <span>{uploadError}</span>
              {file && (
                <button type="button" className="font-medium underline" onClick={() => beginUpload(file, true)}>
                  Try again
                </button>
              )}
            </div>
          )}
          {problem && (
            <div role="alert" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>{problem.message}</p>
              {problem.code === "verify_email" && (
                <button type="button" className="mt-1 font-medium underline" onClick={resendVerification} disabled={resent}>
                  {resent ? "Email sent. Check your inbox." : "Send the email again"}
                </button>
              )}
            </div>
          )}
          {lineWarning && missedLines.length > 0 && (
            <div role="alert" className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>{`Nothing crossed ${missedLines.map((c) => c.line.name).join(" or ")} in the sample we checked, so this count may come back empty.`}</p>
              <div className="mt-1 flex flex-wrap gap-x-4">
                <button type="button" className="font-medium underline" onClick={placeLines}>
                  Place the line for me
                </button>
                <button type="button" className="font-medium underline" onClick={() => start(mainChoice)}>
                  Count anyway
                </button>
              </div>
            </div>
          )}
          {limitNote && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700">
              <span>{limitNote}</span>
              {freePart && (
                <button type="button" className="font-medium link" onClick={() => onTrim(freePart.start, freePart.end, "end")}>
                  Count {formatDuration(freePart.start)} to {formatDuration(freePart.end)} free instead
                </button>
              )}
              <Link href="/pricing" className="font-medium link">
                How pricing works
              </Link>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              {uploading && (
                <div className="mb-1 h-1.5 w-32 overflow-hidden rounded-full bg-gray-200 sm:w-48" aria-hidden="true">
                  <div className="h-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
                </div>
              )}
              <p className="text-gray-800">{summaryLine}</p>
              {detail === "high" && ready && <p className="text-xs text-gray-500">Small or distant objects: 3× the length</p>}
            </div>
            <button type="button" className={buttonClass("primary", "lg", "shrink-0")} disabled={!canStart} onClick={onStartClick}>
              {mainLabel}
            </button>
          </div>
        </div>
      </div>

      <Dialog
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        title={authMode === "sign-up" ? "Create a free account to start" : "Sign in to start your count"}
        description="Your video and settings are saved. We'll email you when the count is done."
      >
        <AuthForm
          mode={authMode}
          providers={providers}
          next={`/continue?billing=${pendingBilling}`}
          onModeChange={setAuthMode}
        />
      </Dialog>
    </div>
  );
};

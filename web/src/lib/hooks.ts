import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Job, TrackData } from "../api/types";
import { buildIndex, loadTracks, type TrackIndex } from "./tracks";

export const useTitle = (title: string | null): void => {
  useEffect(() => {
    document.title = title ? `${title} · Tallyframe` : "Tallyframe: count objects in video";
  }, [title]);
};

const ACTIVE = new Set(["awaiting_payment", "queued", "running"]);

export interface JobState {
  job: Job | null;
  error: ApiError | null;
  reload: () => void;
}

export const useJob = (id: string, accessKey: string | null): JobState => {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const { job: next } = await api.job(id, accessKey);
        if (cancelled) return;
        setJob(next);
        setError(null);
        if (ACTIVE.has(next.status)) timer = window.setTimeout(load, next.status === "running" ? 2000 : 4000);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof ApiError ? err : new ApiError("Something went wrong.", 0));
        if (err instanceof ApiError && err.status === 0) timer = window.setTimeout(load, 5000);
      }
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [id, accessKey, tick]);

  return { job, error, reload: () => setTick((t) => t + 1) };
};

export interface TracksState {
  index: TrackIndex | null;
  data: TrackData | null;
  error: string | null;
}

export const useTracks = (url: string | undefined): TracksState => {
  const [state, setState] = useState<TracksState>({ index: null, data: null, error: null });
  const loadedUrl = useRef<string | null>(null);

  useEffect(() => {
    if (!url) return;
    const base = url.split("?")[0] ?? url;
    if (loadedUrl.current === base) return;
    const controller = new AbortController();
    loadTracks(url, controller.signal)
      .then((data) => {
        loadedUrl.current = base;
        setState({ data, index: buildIndex(data), error: null });
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setState({ index: null, data: null, error: err.message });
      });
    return () => controller.abort();
  }, [url]);

  return state;
};

export const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener("change", onChange);
    onChange();
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
};

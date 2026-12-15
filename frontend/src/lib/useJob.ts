import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "./api";
import { mediaUrl } from "./demo";
import type { JobDetail, TrackData } from "./types";

const ACTIVE = new Set(["awaiting_payment", "queued", "running"]);

export const useJob = (jobId: string) => {
  const [job, setJob] = useState<JobDetail | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api<JobDetail>(`/api/jobs/${jobId}`);
      setJob(data);
      setError("");
      return data;
    } catch (problem) {
      setError(errorMessage(problem));
      return null;
    }
  }, [jobId]);

  useEffect(() => {
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      const data = await load();
      if (!stopped && data && ACTIVE.has(data.status)) timer = window.setTimeout(tick, data.status === "running" ? 2000 : 4000);
    };
    tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [load]);

  return { job, setJob, error, reload: load };
};

export const useTracks = (jobId: string, enabled: boolean) => {
  const [tracks, setTracks] = useState<TrackData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api<{ url: string }>(`/api/jobs/${jobId}/tracks`)
      .then(({ url }) => fetch(url))
      .then((response) => {
        if (!response.ok) throw new Error("We couldn't load the tracking data.");
        return response.json() as Promise<TrackData>;
      })
      .then((data) => { if (!cancelled) setTracks(data); })
      .catch((problem) => { if (!cancelled) setError(errorMessage(problem)); });
    return () => { cancelled = true; };
  }, [jobId, enabled]);
  return { tracks, error };
};

export const videoSource = (job: JobDetail): string | null => {
  if (job.has_source) return mediaUrl(`/api/jobs/${job.id}/source`);
  if (job.has_video) return mediaUrl(`/api/jobs/${job.id}/video`);
  return null;
};

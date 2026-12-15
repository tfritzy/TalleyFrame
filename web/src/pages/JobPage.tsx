import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Job, Region, TrackData } from "../api/types";
import { BackIcon, TrashIcon } from "../components/icons";
import { Report } from "../components/Report";
import { Results, type SaveState } from "../components/Results";
import { Loading, Notice, ProgressBar, Spinner, StatusBadge } from "../components/ui";
import { useApp } from "../lib/app-state";
import { computeEvents } from "../lib/counting";
import { formatDate, formatDuration, formatMinutes } from "../lib/format";
import { useJob, useTitle, useTracks } from "../lib/hooks";
import type { TrackIndex } from "../lib/tracks";
import { recallAccessKey, rememberAccessKey } from "../lib/upload";

const STEP_TEXT: Record<string, string> = {
  preparing: "Preparing the video",
  recording: "Recording the stream",
  counting: "Finding and following objects",
  done: "Finishing up",
};

export const JobPage = () => {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const urlKey = params.get("key");
  const [accessKey] = useState(() => urlKey ?? recallAccessKey(id));
  const { user, userLoaded } = useApp();

  useEffect(() => {
    if (urlKey) rememberAccessKey(id, urlKey);
  }, [id, urlKey]);

  const { job, error, reload } = useJob(id, accessKey);
  useTitle(job?.name ?? "Count");

  if (error && !job) {
    if (error.status === 0) return <Loading label="Reconnecting" />;
    return (
      <div className="container page container-narrow">
        <div className="empty">
          <h1>We couldn't open this count</h1>
          <p className="muted">
            {error.status === 404 || error.status === 403 || error.status === 401
              ? "It may have been deleted, or the link is incomplete. Check the link in your email."
              : error.message}
          </p>
          <div className="row">
            {userLoaded && !user && (
              <Link className="btn" to={`/login?next=${encodeURIComponent(`/jobs/${id}`)}`}>
                Sign in
              </Link>
            )}
            <Link className="btn btn-primary" to="/new">
              Start a new count
            </Link>
          </div>
        </div>
      </div>
    );
  }
  if (!job) return <Loading label="Loading count" />;
  if (job.status === "succeeded") return <JobResults job={job} accessKey={accessKey} />;

  return (
    <div className="container page container-narrow">
      <JobHeader job={job} />
      <JobStatus job={job} paid={params.get("paid") === "1"} onRetry={reload} />
    </div>
  );
};

const JobHeader = ({ job, onDeleted }: { job: Job; onDeleted?: () => void }) => {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const meta = [
    formatDate(job.created_at),
    job.duration_seconds ? formatDuration(job.duration_seconds) : null,
    job.model_name,
    job.settings.detail === "high" ? "High detail" : null,
  ].filter(Boolean);

  const remove = async () => {
    if (!window.confirm(`Delete "${job.name}"? The video and results will be removed for good.`)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteJob(job.id);
      onDeleted?.();
      navigate("/dashboard");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "The count couldn't be deleted.");
      setDeleting(false);
    }
  };

  return (
    <div className="job-header">
      {job.owner && (
        <Link to="/dashboard" className="back-link small">
          <BackIcon width={16} height={16} /> All counts
        </Link>
      )}
      <div className="job-header-row">
        <div className="job-title">
          <h1 title={job.name}>{job.name}</h1>
          <p className="small muted">{meta.join(" · ")}</p>
        </div>
        {job.owner && job.status !== "queued" && job.status !== "running" && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={remove} disabled={deleting}>
            <TrashIcon width={16} height={16} /> {deleting ? "Deleting…" : "Delete"}
          </button>
        )}
      </div>
      {deleteError && <Notice tone="error">{deleteError}</Notice>}
    </div>
  );
};

const JobStatus = ({ job, paid, onRetry }: { job: Job; paid: boolean; onRetry: () => void }) => {
  if (job.status === "awaiting_payment")
    return (
      <div className="card card-body stack status-card">
        <div className="row-tight">
          <Spinner />
          <strong>{paid ? "Confirming your payment" : "Waiting for payment"}</strong>
        </div>
        <p className="muted">
          {paid
            ? "This usually takes a few seconds. Processing starts as soon as the payment is confirmed."
            : "Processing starts once checkout is complete. If you closed the checkout page, start the count again."}
        </p>
        {!paid && (
          <div>
            <Link className="btn" to="/new">
              Start again
            </Link>
          </div>
        )}
      </div>
    );

  if (job.status === "queued" || job.status === "running") {
    const step = job.status === "queued" ? "Waiting for a processor" : (STEP_TEXT[job.step ?? ""] ?? "Processing");
    return (
      <div className="card card-body stack status-card">
        <div className="row">
          <StatusBadge status={job.status} progress={job.status === "running" ? job.progress : undefined} />
          <span className="muted">{step}</span>
        </div>
        <ProgressBar value={job.status === "running" ? job.progress : 0} label="Processing progress" />
        <p className="small muted">
          {job.source === "stream" && job.step === "recording"
            ? `Recording for up to ${job.stream_minutes ?? 0} minutes, then counting.`
            : "Larger videos and High detail take longer."}{" "}
          {job.billing === "payment" || job.source === "stream" || (job.duration_seconds ?? 0) >= 120
            ? "You can close this page. We'll email you a link when the results are ready."
            : "You can close this page and find the results under your counts."}
        </p>
      </div>
    );
  }

  if (job.status === "failed")
    return (
      <div className="stack">
        <Notice tone="error">
          <strong>This count couldn't be completed.</strong> {job.message ?? "Something went wrong while processing the video."}
        </Notice>
        <p className="muted">
          {job.billing === "payment"
            ? job.refunded
              ? "Your payment has been refunded in full."
              : "Your payment will be refunded in full."
            : "No minutes were used."}
        </p>
        <div className="row">
          <Link className="btn btn-primary" to="/new">
            Start a new count
          </Link>
          <button type="button" className="btn" onClick={onRetry}>
            Refresh
          </button>
        </div>
      </div>
    );

  return (
    <div className="empty">
      <h2>These results have been deleted</h2>
      <p className="muted">Videos and results are removed automatically after the retention period for your plan.</p>
      <Link className="btn btn-primary" to="/new">
        Start a new count
      </Link>
    </div>
  );
};

const JobResults = ({ job, accessKey }: { job: Job; accessKey: string | null }) => {
  const tracks = useTracks(job.urls.tracks);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "report" ? "report" : "results";

  const setTab = (next: "results" | "report") => {
    const p = new URLSearchParams(params);
    if (next === "report") p.set("tab", "report");
    else p.delete("tab");
    p.delete("paid");
    setParams(p, { replace: true });
  };

  return (
    <div className="container container-wide page">
      <JobHeader job={job} />
      <div className="tabs" role="tablist" aria-label="View">
        <button type="button" role="tab" aria-selected={tab === "results"} onClick={() => setTab("results")}>
          Results
        </button>
        <button type="button" role="tab" aria-selected={tab === "report"} onClick={() => setTab("report")}>
          Report
        </button>
        <span className="tabs-meta small subtle">
          {formatMinutes(job.billable_minutes)} used
          {job.expires_at ? ` · Kept until ${formatDate(job.expires_at)}` : ""}
        </span>
      </div>
      {tracks.error && <Notice tone="error">{tracks.error}</Notice>}
      {!tracks.error && (!tracks.data || !tracks.index) && <Loading label="Loading results" />}
      {tracks.data && tracks.index && <Loaded job={job} data={tracks.data} index={tracks.index} accessKey={accessKey} tab={tab} />}
    </div>
  );
};

const Loaded = ({
  job,
  data,
  index,
  accessKey,
  tab,
}: {
  job: Job;
  data: TrackData;
  index: TrackIndex;
  accessKey: string | null;
  tab: "results" | "report";
}) => {
  const [regions, setRegions] = useState<Region[]>(job.regions);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(regions);
  const editable = Boolean(job.owner || accessKey);

  const events = useMemo(() => computeEvents(data, regions), [data, regions]);

  const save = useCallback(async () => {
    setSaveState("saving");
    try {
      await api.saveRegions(job.id, latest.current, accessKey);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [job.id, accessKey]);

  const onRegionsChange = useCallback(
    (next: Region[], commit: boolean) => {
      latest.current = next;
      setRegions(next);
      if (!commit) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), 400);
    },
    [save],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (tab === "report") return <Report job={job} data={data} index={index} regions={regions} events={events} />;
  return (
    <Results
      job={job}
      data={data}
      index={index}
      regions={regions}
      events={events}
      editable={editable}
      saveState={saveState}
      onRegionsChange={onRegionsChange}
    />
  );
};

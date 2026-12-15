import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FilePicker, ProgressBar } from "../components/FilePicker";
import { choiceMultiplier, defaultChoice, ModelOptions, type ModelChoice } from "../components/ModelOptions";
import { api, errorMessage, putFile, type SignedUpload } from "../lib/api";
import { dateTime, minutes } from "../lib/format";
import { mediaUrl } from "../lib/demo";
import { useSession } from "../lib/session";
import type { Job, JobDetail, ModelInfo } from "../lib/types";

export const StatusBadge = ({ job }: { job: Job }) => {
  const labels: Record<string, [string, string]> = {
    awaiting_payment: ["Waiting for payment", "warn"],
    queued: ["Waiting to start", ""],
    running: [`Counting ${Math.round(job.progress * 100)}%`, "accent"],
    succeeded: ["Done", "good"],
    failed: ["Failed", "bad"],
    cancelled: ["Cancelled", ""],
  };
  const [text, tone] = labels[job.status] ?? [job.status, ""];
  return <span className={`badge ${tone}`}>{text}</span>;
};

export const useModels = (): ModelInfo[] => {
  const [models, setModels] = useState<ModelInfo[]>([]);
  useEffect(() => {
    api<{ models: ModelInfo[] }>("/api/models").then((data) => setModels(data.models)).catch(() => setModels([]));
  }, []);
  return models;
};

const UsageLine = () => {
  const { user } = useSession();
  if (!user) return null;
  const { usage, plan } = user;
  const left = Math.max(0, usage.limit_seconds - usage.used_seconds) + usage.extra_seconds - usage.reserved_seconds;
  return (
    <div className="card">
      <div className="spread">
        <div>
          <div className="stat">{minutes(Math.max(0, left))}</div>
          <div className="stat-label">minutes left this month on {plan.name}{usage.extra_seconds > 0 ? `, including ${minutes(usage.extra_seconds)} extra` : ""}</div>
        </div>
        <Link to="/account" className="button small">Plan and usage</Link>
      </div>
      <div style={{ marginTop: 12 }}>
        <ProgressBar value={Math.min(1, usage.used_seconds / Math.max(1, usage.limit_seconds))} label={`${minutes(usage.used_seconds)} of ${minutes(usage.limit_seconds)} minutes used`} />
      </div>
    </div>
  );
};

const NewJob = ({ onCreated }: { onCreated: (job: JobDetail) => void }) => {
  const { user, config, refresh } = useSession();
  const models = useModels();
  const [source, setSource] = useState<"upload" | "stream">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [streamMinutes, setStreamMinutes] = useState(10);
  const [choice, setChoice] = useState<ModelChoice>(defaultChoice);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  if (!user || !config) return null;
  const plan = user.plan;
  const streams = plan.max_stream_minutes > 0;
  const multiplier = choiceMultiplier(models.find((model) => model.id === choice.modelId), choice, config.detail_levels);

  const body = {
    model_id: choice.modelId,
    classes: choice.classes,
    prompts: choice.prompts,
    detail: choice.detail,
    confidence: choice.confidence,
    annotate: choice.annotate,
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      let job: JobDetail;
      if (source === "upload") {
        if (!file) throw new Error("Please choose a video first.");
        if (file.size > plan.max_upload_mb * 1024 * 1024) throw new Error(`Your plan allows files up to ${plan.max_upload_mb} MB.`);
        setProgress(0);
        const signed = await api<SignedUpload>("/api/uploads", {
          method: "POST",
          json: { filename: file.name, size_bytes: file.size, content_type: file.type || "video/mp4" },
        });
        await putFile(signed, file, setProgress);
        job = await api<JobDetail>("/api/jobs", { method: "POST", json: { upload_id: signed.upload_id, ...body } });
      } else {
        job = await api<JobDetail>("/api/jobs/stream", { method: "POST", json: { url, minutes: streamMinutes, ...body } });
      }
      setFile(null);
      setProgress(null);
      await refresh();
      onCreated(job);
    } catch (problem) {
      setProgress(null);
      setError(errorMessage(problem));
    }
  };

  return (
    <form className="card stack" onSubmit={submit}>
      <div className="spread">
        <h2 style={{ margin: 0 }}>Count something new</h2>
        <div className="segmented" role="group" aria-label="Source">
          <button type="button" className={source === "upload" ? "on" : ""} onClick={() => setSource("upload")}>Video file</button>
          <button type="button" className={source === "stream" ? "on" : ""} onClick={() => setSource("stream")}>Live stream</button>
        </div>
      </div>
      {source === "upload" ? (
        <FilePicker file={file} onFile={setFile} maxMb={plan.max_upload_mb} />
      ) : streams ? (
        <div className="grid grid-2">
          <label className="field">
            <span>Stream link</span>
            <input type="url" required placeholder="rtsp://camera.example.com/live or an HLS .m3u8 link" value={url} onChange={(event) => setUrl(event.target.value)} />
            <div className="hint">RTSP, RTMP, HLS and plain video links work. The camera has to be reachable from the internet.</div>
          </label>
          <label className="field">
            <span>Record for (minutes)</span>
            <input type="number" min={1} max={plan.max_stream_minutes} value={streamMinutes} onChange={(event) => setStreamMinutes(Number(event.target.value))} />
            <div className="hint">Up to {plan.max_stream_minutes} minutes on your plan.</div>
          </label>
        </div>
      ) : (
        <p className="notice">Live streams come with Starter and Pro. <Link to="/pricing">See plans</Link></p>
      )}
      <ModelOptions models={models} plan={plan} levels={config.detail_levels} value={choice} onChange={setChoice} />
      {source === "upload" && plan.id === "free" && (
        <p className="hint">The free test run takes clips up to {plan.max_video_minutes} minute. For a longer video, you can <Link to="/single">pay for just that one</Link>.</p>
      )}
      {progress !== null && <ProgressBar value={progress} label="Uploading" />}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="button primary" disabled={progress !== null || (source === "stream" && !streams)}>
          {progress !== null ? "Uploading…" : "Start counting"}
        </button>
        {source === "stream" && streams && <span className="muted small">Uses about {minutes(streamMinutes * 60 * multiplier)} minutes.</span>}
      </div>
    </form>
  );
};

export const Dashboard = () => {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<Job[] | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api<{ jobs: Job[] }>("/api/jobs")
        .then((data) => { if (!stop) setJobs(data.jobs); })
        .catch(() => undefined);
    load();
    const timer = window.setInterval(load, 5000);
    return () => { stop = true; window.clearInterval(timer); };
  }, []);

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(280px, 2fr)", alignItems: "start" }}>
      <NewJob onCreated={(job) => navigate(`/jobs/${job.id}`)} />
      <div className="stack">
        <UsageLine />
        <div className="card">
          <h3>Your videos</h3>
          {jobs === null && <p className="muted">Loading…</p>}
          {jobs?.length === 0 && <p className="muted">Nothing yet. Your counts will show up here.</p>}
          <ul className="job-list">
            {jobs?.map((job) => (
              <li key={job.id}>
                <Link to={`/jobs/${job.id}`}>
                  {job.has_thumbnail ? <img className="thumb" src={mediaUrl(`/api/jobs/${job.id}/thumbnail`)} alt="" loading="lazy" /> : <div className="thumb" />}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>{job.source_name}</div>
                    <div className="small muted">{dateTime(job.created_at)} · {job.model_name}</div>
                    <div className="small muted">{(job.top_classes ?? []).slice(0, 3).map((item) => `${item.total} ${item.name}`).join(", ")}</div>
                  </div>
                  <StatusBadge job={job} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

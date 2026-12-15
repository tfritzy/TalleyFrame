import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FilePicker, ProgressBar } from "../components/FilePicker";
import { defaultChoice, ModelOptions, type ModelChoice } from "../components/ModelOptions";
import { api, errorMessage, putFile, type SignedUpload } from "../lib/api";
import { dollars, duration, minutes, multiplierLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Quote } from "../lib/types";
import { useModels } from "./Dashboard";

export const Single = () => {
  const { config, user } = useSession();
  const models = useModels();
  const [params] = useSearchParams();
  const [file, setFile] = useState<File | null>(null);
  const [upload, setUpload] = useState<SignedUpload | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [choice, setChoice] = useState<ModelChoice>(defaultChoice);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const options = {
    model_id: choice.modelId,
    classes: choice.classes,
    prompts: choice.prompts,
    detail: choice.detail,
    confidence: choice.confidence,
    annotate: choice.annotate,
  };
  const optionsKey = JSON.stringify(options);

  useEffect(() => {
    if (!upload) return;
    let cancelled = false;
    setQuoting(true);
    const timer = window.setTimeout(() => {
      api<Quote>("/api/single/quote", { method: "POST", json: { upload_id: upload.upload_id, upload_token: upload.upload_token, ...JSON.parse(optionsKey) } })
        .then((data) => { if (!cancelled) { setQuote(data); setError(""); } })
        .catch((problem) => { if (!cancelled) { setQuote(null); setError(errorMessage(problem)); } })
        .finally(() => { if (!cancelled) setQuoting(false); });
    }, 400);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [upload, optionsKey]);

  if (!config) return <p className="muted">Loading…</p>;
  const single = config.single_video;

  const chooseFile = async (chosen: File | null) => {
    setFile(chosen);
    setUpload(null);
    setQuote(null);
    setError("");
    if (!chosen) return;
    if (chosen.size > single.max_upload_mb * 1024 * 1024) {
      setError(`Single videos can be up to ${single.max_upload_mb >= 1024 ? `${single.max_upload_mb / 1024} GB` : `${single.max_upload_mb} MB`}.`);
      return;
    }
    try {
      setProgress(0);
      const signed = await api<SignedUpload>("/api/single/uploads", {
        method: "POST",
        json: { filename: chosen.name, size_bytes: chosen.size, content_type: chosen.type || "video/mp4" },
      });
      await putFile(signed, chosen, setProgress);
      setUpload(signed);
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setProgress(null);
    }
  };

  const pay = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!upload || !quote) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ url: string }>("/api/single/checkout", {
        method: "POST",
        json: { upload_id: upload.upload_id, upload_token: upload.upload_token, email: user ? null : email, ...options },
      });
      window.location.href = result.url;
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={pay} style={{ maxWidth: 820 }}>
      <div>
        <h1>Count one video</h1>
        <p className="muted">
          No subscription. {single.cents_per_minute} cents a minute of video, {dollars(single.minimum_cents)} minimum, videos up to {single.max_video_minutes} minutes.
          You see the exact price before you pay, and if the count fails you get your money back.
        </p>
        {params.get("cancelled") && <p className="notice">Checkout was cancelled, so nothing was charged. You can upload the video again to try once more.</p>}
        {!single.enabled && <p className="notice warn">Single-video payments aren't switched on yet.</p>}
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>1. Your video</h2>
        <FilePicker file={file} onFile={chooseFile} maxMb={single.max_upload_mb} />
        {progress !== null && <ProgressBar value={progress} label="Uploading" />}
        {upload && <p className="success small">Uploaded.</p>}
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>2. What to count</h2>
        <ModelOptions models={models} plan={null} levels={config.detail_levels} value={choice} onChange={setChoice} />
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>3. Price</h2>
        {!upload && <p className="muted">Upload the video to see the price.</p>}
        {upload && quoting && !quote && <p className="muted">Working out the price…</p>}
        {quote && (
          <>
            <div className="spread">
              <div>
                <div className="price">{dollars(quote.price_cents)}</div>
                <div className="muted small">
                  {duration(quote.video_seconds)} of video{quote.multiplier !== 1 ? ` at ${multiplierLabel(quote.multiplier)} for these settings` : ""}, so {minutes(quote.billable_minutes * 60)} minutes at {single.cents_per_minute} cents.
                  {quote.minimum_applied ? ` The ${dollars(single.minimum_cents)} minimum applies.` : ""}
                </div>
              </div>
              {quoting && <span className="muted small">Updating…</span>}
            </div>
            {user ? (
              <p className="small muted">The results will be on your videos page, and we'll email {user.email} when they're ready.</p>
            ) : (
              <label className="field">
                <span>Email for the results link</span>
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
                <div className="hint">We'll email a link to the results. It also signs you in so you can draw lines and zones. Already have an account? <Link to="/login?next=/single">Sign in</Link> first.</div>
              </label>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="button primary" disabled={!quote || quoting || busy || !single.enabled}>
            {busy ? "Opening checkout…" : quote ? `Pay ${dollars(quote.price_cents)} and start` : "Pay and start"}
          </button>
          <span className="muted small">Payment is handled by Stripe.</span>
        </div>
      </div>
    </form>
  );
};

export const SingleThanks = () => {
  const { user } = useSession();
  const [params] = useSearchParams();
  const job = params.get("job");
  return (
    <div className="card" style={{ maxWidth: 620 }}>
      <h1>Thanks, your video is being counted</h1>
      <p>We'll email you a link to the results when they're ready, usually within a few minutes of the video's length. If the count fails, we'll refund your payment and let you know.</p>
      {user && job && <Link className="button primary" to={`/jobs/${job}`}>Watch progress</Link>}
    </div>
  );
};

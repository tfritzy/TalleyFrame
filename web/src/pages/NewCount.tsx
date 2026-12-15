import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError, type QuoteRequest } from "../api/client";
import type { CountSettings, Detail, ModelId, Quote, Upload } from "../api/types";
import { CloseIcon } from "../components/icons";
import { PageHeader } from "../components/Layout";
import { TypePicker } from "../components/TypePicker";
import { Notice, ProgressBar, Spinner } from "../components/ui";
import { Uploader } from "../components/Uploader";
import { useApp, usePlan } from "../lib/app-state";
import { formatBytes, formatDuration, formatLimit, formatMinutes, formatMoneyExact, formatMultiplier } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { takeSelectedFile } from "../lib/selected-file";
import { clearPending, loadPending, rememberAccessKey, savePending, uploadVideo, type UploadHandle } from "../lib/upload";

type Source = "upload" | "stream";

type UploadState =
  | { phase: "empty" }
  | { phase: "uploading"; filename: string; size: number; progress: number }
  | { phase: "checking"; filename: string; size: number }
  | { phase: "ready"; upload: Upload }
  | { phase: "error"; message: string };

const catalogCache = new Map<string, string[]>();

const useCatalog = (model: ModelId) => {
  const [labels, setLabels] = useState<string[]>(() => catalogCache.get(model) ?? []);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (model === "describe") return;
    const cached = catalogCache.get(model);
    if (cached) {
      setLabels(cached);
      return;
    }
    let cancelled = false;
    api
      .catalog(model)
      .then(({ labels: list }) => {
        catalogCache.set(model, list);
        if (!cancelled) setLabels(list);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [model]);
  return { labels, error };
};

const PromptInput = ({ prompts, onChange, max }: { prompts: string[]; onChange: (next: string[]) => void; max: number }) => {
  const [text, setText] = useState("");
  const add = () => {
    const value = text.split(/\s+/).join(" ").trim();
    if (!value || prompts.length >= max) return;
    if (!prompts.some((p) => p.toLowerCase() === value.toLowerCase())) onChange([...prompts, value.slice(0, 60)]);
    setText("");
  };
  return (
    <div className="stack-sm">
      {prompts.length > 0 && (
        <ul className="chips" aria-label="Descriptions">
          {prompts.map((p) => (
            <li key={p} className="chip">
              <span>{p}</span>
              <button type="button" aria-label={`Remove ${p}`} onClick={() => onChange(prompts.filter((x) => x !== p))}>
                <CloseIcon width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="input-row">
        <label htmlFor="prompt-input" className="visually-hidden">
          Describe something to count
        </label>
        <input
          id="prompt-input"
          className="input"
          value={text}
          maxLength={60}
          disabled={prompts.length >= max}
          placeholder={prompts.length >= max ? `You've added ${max} descriptions` : "e.g. person with a stroller"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn" onClick={add} disabled={!text.trim() || prompts.length >= max}>
          Add
        </button>
      </div>
    </div>
  );
};

const describeError = (err: unknown): string => (err instanceof ApiError ? err.message : "Something went wrong. Please try again.");

export const NewCount = () => {
  useTitle("New count");
  const { config, user, userLoaded } = useApp();
  const plan = usePlan(user?.plan);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const source: Source = params.get("source") === "stream" ? "stream" : "upload";
  const canceled = params.get("canceled") === "1";

  const [upload, setUpload] = useState<UploadState>({ phase: "empty" });
  const handleRef = useRef<UploadHandle | null>(null);

  const [model, setModel] = useState<ModelId>("everyday");
  const [classes, setClasses] = useState<Record<"everyday" | "broad", string[]>>({ everyday: [], broad: [] });
  const [prompts, setPrompts] = useState<string[]>([]);
  const [detail, setDetail] = useState<Detail>("standard");

  const [streamUrl, setStreamUrl] = useState("");
  const [streamMinutes, setStreamMinutes] = useState(10);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const catalog = useCatalog(model);
  const narrowMax = config?.multipliers.broad_narrow_max_types ?? 20;

  const startUpload = useCallback((file: File) => {
    handleRef.current?.cancel();
    setUpload({ phase: "uploading", filename: file.name, size: file.size, progress: 0 });
    const handle = uploadVideo(file, (fraction) => {
      setUpload((prev) =>
        prev.phase === "uploading" && fraction < 1
          ? { ...prev, progress: fraction }
          : prev.phase === "uploading"
            ? { phase: "checking", filename: prev.filename, size: prev.size }
            : prev,
      );
    });
    handleRef.current = handle;
    handle.promise
      .then((result) => {
        if (handleRef.current !== handle) return;
        handleRef.current = null;
        if (result.status !== "ready") {
          setUpload({ phase: "error", message: "We couldn't read that video. Try another file." });
          return;
        }
        savePending({ uploadId: result.id, filename: result.filename, savedAt: Date.now() });
        setUpload({ phase: "ready", upload: result });
      })
      .catch((err: unknown) => {
        if (handleRef.current !== handle) return;
        handleRef.current = null;
        if (err instanceof DOMException && err.name === "AbortError") {
          setUpload({ phase: "empty" });
          return;
        }
        setUpload({ phase: "error", message: describeError(err) });
      });
  }, []);

  useEffect(() => {
    const file = takeSelectedFile();
    if (file) {
      startUpload(file);
      return;
    }
    const pending = loadPending();
    if (!pending) return;
    setUpload({ phase: "checking", filename: pending.filename, size: 0 });
    api
      .completeUpload(pending.uploadId)
      .then((result) => setUpload(result.status === "ready" ? { phase: "ready", upload: result } : { phase: "empty" }))
      .catch(() => {
        clearPending();
        setUpload({ phase: "empty" });
      });
  }, [startUpload]);

  useEffect(() => () => handleRef.current?.cancel(), []);

  useEffect(() => {
    if (user && !email) setEmail(user.email);
  }, [user, email]);

  const clearUpload = () => {
    handleRef.current?.cancel();
    handleRef.current = null;
    clearPending();
    setUpload({ phase: "empty" });
    setQuote(null);
  };

  const settings: CountSettings = useMemo(
    () => ({
      model,
      classes: model === "describe" ? [] : classes[model],
      prompts: model === "describe" ? prompts : [],
      detail,
    }),
    [model, classes, prompts, detail],
  );

  const streamsAllowed = Boolean(user && plan?.streams);
  const maxStreamMinutes = plan?.max_stream_minutes || 120;

  const request: QuoteRequest | null = useMemo(() => {
    if (model === "describe" && prompts.length === 0) return null;
    if (source === "upload") {
      if (upload.phase !== "ready") return null;
      return { upload_id: upload.upload.id, settings };
    }
    if (!streamsAllowed || !streamUrl.trim() || streamMinutes < 1) return null;
    return { stream_url: streamUrl.trim(), stream_minutes: streamMinutes, settings };
  }, [model, prompts.length, source, upload, settings, streamsAllowed, streamUrl, streamMinutes]);

  const requestKey = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!request) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    const controller = new AbortController();
    setQuoting(true);
    const timer = window.setTimeout(() => {
      api
        .quote(request, controller.signal)
        .then((q) => {
          setQuote(q);
          setQuoteError(null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setQuote(null);
          setQuoteError(describeError(err));
        })
        .finally(() => !controller.signal.aborted && setQuoting(false));
    }, source === "stream" ? 500 : 150);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [requestKey, user?.id]);

  const switchSource = (next: Source) => {
    const nextParams = new URLSearchParams(params);
    if (next === "stream") nextParams.set("source", "stream");
    else nextParams.delete("source");
    nextParams.delete("canceled");
    setParams(nextParams, { replace: true });
    setSubmitError(null);
  };

  const startWithPlan = async () => {
    if (!request) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { job } = await api.createJob(request);
      clearPending();
      navigate(`/jobs/${job.id}`);
    } catch (err) {
      setSubmitError(describeError(err));
      setSubmitting(false);
    }
  };

  const payOnce = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!request || source !== "upload") return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await api.checkoutVideo({ ...request, email: email.trim() });
      rememberAccessKey(result.job_id, result.access_key);
      clearPending();
      window.location.assign(result.checkout_url);
    } catch (err) {
      setSubmitError(describeError(err));
      setSubmitting(false);
    }
  };

  const models = config?.models ?? [];
  const highMultiplier = config?.multipliers.detail_high ?? 3;
  const loginNext = `/login?next=${encodeURIComponent(source === "stream" ? "/new?source=stream" : "/new")}`;

  return (
    <div className="container page">
      <PageHeader title="New count" />
      {canceled && (
        <div className="page-notice">
          <Notice tone="warning">Payment was canceled and nothing was charged. Your video is still here when you're ready.</Notice>
        </div>
      )}
      <div className="new-grid">
        <div className="new-main">
          <section className="card" aria-labelledby="source-title">
            <div className="card-header">
              <h2 id="source-title" className="card-title">
                1. Video
              </h2>
              <div className="segmented" role="group" aria-label="Source">
                <button type="button" aria-pressed={source === "upload"} onClick={() => switchSource("upload")}>
                  File
                </button>
                <button type="button" aria-pressed={source === "stream"} onClick={() => switchSource("stream")}>
                  Live stream
                </button>
              </div>
            </div>
            <div className="card-body">
              {source === "upload" ? (
                <UploadPanel state={upload} onFile={startUpload} onClear={clearUpload} />
              ) : (
                <StreamPanel
                  allowed={streamsAllowed}
                  signedIn={Boolean(user)}
                  loginHref={loginNext}
                  url={streamUrl}
                  minutes={streamMinutes}
                  maxMinutes={maxStreamMinutes}
                  onUrl={setStreamUrl}
                  onMinutes={setStreamMinutes}
                />
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="what-title">
            <div className="card-header">
              <h2 id="what-title" className="card-title">
                2. What to count
              </h2>
            </div>
            <div className="card-body stack">
              <fieldset className="options">
                <legend className="visually-hidden">Model</legend>
                {models.map((m) => (
                  <label key={m.id} className={`option${model === m.id ? " is-selected" : ""}`}>
                    <input type="radio" name="model" value={m.id} checked={model === m.id} onChange={() => setModel(m.id)} />
                    <span className="option-text">
                      <span className="option-title">{m.name}</span>
                      <span className="option-desc">{m.summary}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              {model === "everyday" && (
                <div className="field">
                  <span className="field-label">Only count these types (optional)</span>
                  <TypePicker
                    label="object types"
                    options={catalog.labels}
                    selected={classes.everyday}
                    onChange={(next) => setClasses((c) => ({ ...c, everyday: next }))}
                    placeholder="Search, e.g. person, car, bicycle"
                  />
                  <span className="field-hint">Leave empty to count all {catalog.labels.length || 80} types.</span>
                </div>
              )}
              {model === "broad" && (
                <div className="field">
                  <span className="field-label">Types to count</span>
                  <TypePicker
                    label="object types"
                    options={catalog.labels}
                    selected={classes.broad}
                    onChange={(next) => setClasses((c) => ({ ...c, broad: next }))}
                    placeholder="Search more than 4,500 types"
                    max={narrowMax}
                  />
                  <span className="field-hint">
                    {classes.broad.length === 0
                      ? `Leave empty to find every type at ${formatMultiplier(config?.multipliers.broad_full ?? 2)} minutes, or pick up to ${narrowMax} at the standard rate.`
                      : `${classes.broad.length} of ${narrowMax} picked.`}
                  </span>
                  {catalog.error && <p className="field-error">{catalog.error}</p>}
                </div>
              )}
              {model === "describe" && (
                <div className="field">
                  <span className="field-label">Describe what to count</span>
                  <PromptInput prompts={prompts} onChange={setPrompts} max={10} />
                  <span className="field-hint">Short descriptions work best. Add up to 10, and each is counted separately.</span>
                </div>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="detail-title">
            <div className="card-header">
              <h2 id="detail-title" className="card-title">
                3. Detail
              </h2>
            </div>
            <div className="card-body">
              <fieldset className="options options-row">
                <legend className="visually-hidden">Detail</legend>
                <label className={`option${detail === "standard" ? " is-selected" : ""}`}>
                  <input type="radio" name="detail" checked={detail === "standard"} onChange={() => setDetail("standard")} />
                  <span className="option-text">
                    <span className="option-title">Standard</span>
                    <span className="option-desc">Right for most videos.</span>
                  </span>
                </label>
                <label className={`option${detail === "high" ? " is-selected" : ""}`}>
                  <input type="radio" name="detail" checked={detail === "high"} onChange={() => setDetail("high")} />
                  <span className="option-text">
                    <span className="option-title">High</span>
                    <span className="option-desc">
                      Finds small or distant objects. Slower, uses {formatMultiplier(highMultiplier)} minutes.
                    </span>
                  </span>
                </label>
              </fieldset>
            </div>
          </section>
        </div>

        <aside className="new-side" aria-labelledby="summary-title">
          <div className="card summary">
            <div className="card-header">
              <h2 id="summary-title" className="card-title">
                Price
              </h2>
              {quoting && <Spinner label="Updating price" />}
            </div>
            <div className="card-body stack">
              <Summary
                quote={quote}
                quoteError={quoteError}
                source={source}
                waiting={!request}
                needsPrompt={model === "describe" && prompts.length === 0}
              />
              {submitError && <Notice tone="error">{submitError}</Notice>}
              {quote && userLoaded && (
                <Checkout
                  quote={quote}
                  source={source}
                  signedIn={Boolean(user)}
                  billingEnabled={Boolean(config?.billing_enabled)}
                  loginHref={loginNext}
                  freeMinutes={config?.plans.find((p) => p.id === "free")?.monthly_minutes ?? 15}
                  email={email}
                  onEmail={setEmail}
                  submitting={submitting}
                  onStart={startWithPlan}
                  onPay={payOnce}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

const UploadPanel = ({ state, onFile, onClear }: { state: UploadState; onFile: (file: File) => void; onClear: () => void }) => {
  if (state.phase === "empty") return <Uploader compact showStreamLink={false} onFile={onFile} />;
  if (state.phase === "error")
    return (
      <div className="stack">
        <Notice tone="error">{state.message}</Notice>
        <Uploader compact showStreamLink={false} onFile={onFile} />
      </div>
    );
  const name = state.phase === "ready" ? state.upload.filename : state.filename;
  return (
    <div className="file-row">
      <div className="file-info">
        <p className="file-name" title={name}>
          {name}
        </p>
        {state.phase === "uploading" && (
          <>
            <ProgressBar value={state.progress} label="Upload progress" />
            <p className="small subtle num">
              Uploading {Math.round(state.progress * 100)}% of {formatBytes(state.size)}
            </p>
          </>
        )}
        {state.phase === "checking" && (
          <p className="small subtle row-tight">
            <Spinner label="Checking video" /> Checking video…
          </p>
        )}
        {state.phase === "ready" && (
          <p className="small subtle num">
            {formatDuration(state.upload.duration_seconds ?? 0)}
            {state.upload.width && state.upload.height ? ` · ${state.upload.width}×${state.upload.height}` : ""}
            {state.upload.size_bytes ? ` · ${formatBytes(state.upload.size_bytes)}` : ""}
          </p>
        )}
      </div>
      <button type="button" className="btn btn-sm" onClick={onClear}>
        {state.phase === "uploading" ? "Cancel" : "Change"}
      </button>
    </div>
  );
};

interface StreamPanelProps {
  allowed: boolean;
  signedIn: boolean;
  loginHref: string;
  url: string;
  minutes: number;
  maxMinutes: number;
  onUrl: (value: string) => void;
  onMinutes: (value: number) => void;
}

const StreamPanel = ({ allowed, signedIn, loginHref, url, minutes, maxMinutes, onUrl, onMinutes }: StreamPanelProps) => {
  if (!allowed)
    return (
      <Notice>
        Live streams are included with the Starter and Pro plans.{" "}
        {signedIn ? <Link to="/pricing">Compare plans</Link> : <><Link to={loginHref}>Sign in</Link> or <Link to="/pricing">see plans</Link>.</>}
      </Notice>
    );
  return (
    <div className="stack">
      <div className="field">
        <label className="field-label" htmlFor="stream-url">
          Stream URL
        </label>
        <input
          id="stream-url"
          className="input"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="rtsp://, rtmp:// or https:// (HLS)"
          value={url}
          onChange={(e) => onUrl(e.target.value)}
        />
      </div>
      <div className="field field-narrow">
        <label className="field-label" htmlFor="stream-minutes">
          Record for
        </label>
        <div className="input-suffix">
          <input
            id="stream-minutes"
            className="input num"
            type="number"
            min={1}
            max={maxMinutes}
            value={minutes}
            onChange={(e) => onMinutes(Math.max(1, Math.min(maxMinutes, Number(e.target.value) || 1)))}
          />
          <span>minutes</span>
        </div>
        <span className="field-hint">Up to {maxMinutes} minutes. You're charged for the time actually recorded.</span>
      </div>
    </div>
  );
};

const Summary = ({
  quote,
  quoteError,
  source,
  waiting,
  needsPrompt,
}: {
  quote: Quote | null;
  quoteError: string | null;
  source: Source;
  waiting: boolean;
  needsPrompt: boolean;
}) => {
  if (quoteError) return <Notice tone="error">{quoteError}</Notice>;
  if (waiting || !quote)
    return (
      <p className="muted small">
        {needsPrompt
          ? "Add a description to see the price."
          : source === "upload"
            ? "Add a video to see the price."
            : "Enter a stream URL to see the price."}
      </p>
    );
  return (
    <dl className="summary-list">
      <div>
        <dt>{source === "stream" ? "Recording" : "Video length"}</dt>
        <dd className="num">{formatDuration(quote.duration_seconds)}</dd>
      </div>
      {quote.parts.map((part) => (
        <div key={part.label}>
          <dt>{part.label}</dt>
          <dd className="num">{formatMultiplier(part.value)}</dd>
        </div>
      ))}
      <div className="summary-total">
        <dt>Minutes used</dt>
        <dd className="num">{formatMinutes(quote.billable_minutes)}</dd>
      </div>
    </dl>
  );
};

interface CheckoutProps {
  quote: Quote;
  source: Source;
  signedIn: boolean;
  billingEnabled: boolean;
  loginHref: string;
  freeMinutes: number;
  email: string;
  onEmail: (value: string) => void;
  submitting: boolean;
  onStart: () => void;
  onPay: (event?: FormEvent) => void;
}

const Checkout = ({ quote, source, signedIn, billingEnabled, loginHref, freeMinutes, email, onEmail, submitting, onStart, onPay }: CheckoutProps) => {
  const account = quote.account;
  const ppv = quote.pay_per_video;
  const canPayOnce = billingEnabled && source === "upload" && ppv.within_length_limit;

  if (signedIn && account) {
    const blocked = !account.enough || !account.within_length_limit;
    return (
      <div className="stack">
        <p className="small muted num">
          You have {formatMinutes(account.available_minutes)} left{account.enough ? `, ${formatMinutes(Math.max(0, account.available_minutes - quote.billable_minutes))} after this count` : ""}.
        </p>
        {!account.within_length_limit && (
          <Notice tone="warning">
            Your plan handles videos up to {formatLimit(account.max_video_seconds)} long. <Link to="/pricing">Upgrade</Link>
            {canPayOnce ? " or pay for this video once." : "."}
          </Notice>
        )}
        {account.within_length_limit && !account.enough && (
          <Notice tone="warning">
            This count needs {formatMinutes(quote.billable_minutes)}.{" "}
            {account.plan === "free" ? (
              <>
                <Link to="/pricing">Upgrade</Link> for more minutes{canPayOnce ? " or pay for this video once." : "."}
              </>
            ) : (
              <Link to="/account#minutes">Buy extra minutes</Link>
            )}
          </Notice>
        )}
        {!blocked && (
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onStart} disabled={submitting}>
            {submitting ? "Starting…" : "Start count"}
          </button>
        )}
        {blocked && canPayOnce && (
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => onPay()} disabled={submitting}>
            {submitting ? "Opening checkout…" : `Pay ${formatMoneyExact(ppv.cents)} and start`}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="stack">
      {canPayOnce ? (
        <form className="stack" onSubmit={onPay}>
          <div className="price-line">
            <span>Pay once</span>
            <strong className="num">{formatMoneyExact(ppv.cents)}</strong>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="checkout-email">
              Email for your results link
            </label>
            <input
              id="checkout-email"
              className="input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
            {submitting ? "Opening checkout…" : "Pay and start"}
          </button>
          <p className="small subtle">No account needed. If processing fails, you're refunded automatically.</p>
        </form>
      ) : (
        source === "upload" && !ppv.within_length_limit && <Notice tone="warning">This video is longer than we can count in one go. Try a shorter clip.</Notice>
      )}
      <div className={canPayOnce ? "divider-text" : undefined}>{canPayOnce && <span>or</span>}</div>
      <Link className="btn btn-block" to={loginHref}>
        Sign in to use {freeMinutes} free minutes a month
      </Link>
    </div>
  );
};

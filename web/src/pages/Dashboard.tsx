import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Account, Job } from "../api/types";
import { PageHeader } from "../components/Layout";
import { Loading, Notice, ProgressBar, StatusBadge } from "../components/ui";
import { Uploader } from "../components/Uploader";
import { useApp, usePlan } from "../lib/app-state";
import { formatDate, formatDuration, formatMinutes, plural } from "../lib/format";
import { useTitle } from "../lib/hooks";

const ACTIVE = new Set(["awaiting_payment", "queued", "running"]);

export const Dashboard = () => {
  useTitle("Your counts");
  const { user } = useApp();
  const plan = usePlan(user?.plan);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let cancelled = false;
    const load = async () => {
      try {
        const [{ jobs: list }, acct] = await Promise.all([api.jobs(), api.account()]);
        if (cancelled) return;
        setJobs(list);
        setAccount(acct);
        setError(null);
        if (list.some((j) => ACTIVE.has(j.status))) timer = window.setTimeout(load, 4000);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Your counts couldn't be loaded.");
      }
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const balance = account?.balance;
  const used = balance ? balance.plan_used_minutes / Math.max(1, balance.plan_minutes) : 0;

  return (
    <div className="container page">
      <PageHeader title="Your counts" />
      {error && <Notice tone="error">{error}</Notice>}
      {balance && plan && (
        <div className="usage-strip card">
          <div className="usage-text">
            <p>
              <strong>{plan.name} plan</strong>{" "}
              <span className="muted num">
                · {formatMinutes(balance.plan_used_minutes)} of {formatMinutes(balance.plan_minutes)} used
                {balance.period_end ? ` · resets ${formatDate(balance.period_end)}` : " this month"}
              </span>
            </p>
            {balance.pack_minutes_left > 0 && (
              <p className="small muted num">
                Plus {formatMinutes(balance.pack_minutes_left)} of extra minutes{balance.packs_usable ? "" : " (available on paid plans)"}
              </p>
            )}
          </div>
          <div className="usage-bar">
            <ProgressBar value={used} label="Minutes used this period" />
          </div>
          <Link className="btn btn-sm" to={plan.id === "free" ? "/pricing" : "/account#minutes"}>
            {plan.id === "free" ? "Upgrade" : "Get more minutes"}
          </Link>
        </div>
      )}
      {!jobs && !error && <Loading label="Loading your counts" />}
      {jobs && jobs.length === 0 && (
        <div className="card card-body empty-start">
          <h2>Count your first video</h2>
          <p className="muted">Upload a recording to see every object outlined, counted and ready to export.</p>
          <Uploader />
        </div>
      )}
      {jobs && jobs.length > 0 && (
        <ul className="job-list" aria-label={plural(jobs.length, "count")}>
          {jobs.map((job) => (
            <li key={job.id}>
              <Link to={`/jobs/${job.id}`} className="job-item">
                <div className="job-thumb" aria-hidden="true">
                  {job.urls.poster ? <img src={job.urls.poster} alt="" loading="lazy" /> : null}
                </div>
                <div className="job-item-text">
                  <p className="job-item-name">{job.name}</p>
                  <p className="small muted">
                    {formatDate(job.created_at)}
                    {job.duration_seconds ? ` · ${formatDuration(job.duration_seconds)}` : ""} · {job.model_name}
                  </p>
                  {job.status === "succeeded" && job.summary && (
                    <p className="small num">
                      {plural(job.summary.objects, "object")}
                      {job.summary.by_label.length > 0 &&
                        `: ${job.summary.by_label
                          .slice(0, 3)
                          .map((l) => `${l.count} ${l.label}`)
                          .join(", ")}${job.summary.by_label.length > 3 ? ", …" : ""}`}
                    </p>
                  )}
                </div>
                <div className="job-item-status">
                  <StatusBadge status={job.status} progress={job.status === "running" ? job.progress : undefined} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

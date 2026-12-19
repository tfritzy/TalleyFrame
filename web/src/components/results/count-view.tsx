"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cleanTracks } from "@/lib/core/clean-tracks";
import type { Region, Tracks } from "@/lib/core/counting";
import { formatCents, formatDuration, formatMinutes } from "@/lib/core/plans";
import { capitalize, plural } from "@/lib/core/text";
import { authClient } from "@/lib/auth-client";
import { api, errorMessage } from "@/lib/client/api";
import type { CountInfo } from "@/lib/client/types";
import { Menu } from "../menu";
import { buttonClass, inputClass } from "../ui";
import { CountResults } from "./count-results";

type Source = { kind: "own"; id: string } | { kind: "shared"; token: string };

interface Props {
  source: Source;
  paid?: boolean;
  sessionId?: string | null;
  footer?: ReactNode;
}

const STEP_TEXT: Record<string, string> = {
  downloading: "Getting your video ready",
  detecting: "Finding and following objects",
  encoding: "Making the playback video",
  saving: "Saving your results",
};

const ACTIVE = new Set(["queued", "running", "awaiting_payment"]);

const STAGES = ["queued", "waiting", "downloading", "detecting", "encoding", "saving"];

const stage = (c: CountInfo): number => (c.status === "queued" ? 0 : Math.max(1, STAGES.indexOf(c.step ?? "waiting")));

const keepProgress = (prev: CountInfo | null, next: CountInfo): CountInfo => {
  if (!prev || prev.id !== next.id) return next;
  if ((prev.status !== "queued" && prev.status !== "running") || (next.status !== "queued" && next.status !== "running")) return next;
  const before = stage(prev);
  const after = stage(next);
  if (after < before || (after === before && next.progress < prev.progress)) {
    return { ...next, status: prev.status, step: prev.step, progress: prev.progress };
  }
  return next;
};

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

const formatDay = (iso: string): string => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export const CountView = ({ source, paid = false, sessionId = null, footer = null }: Props) => {
  const router = useRouter();
  const session = authClient.useSession();
  const own = source.kind === "own";
  const [count, setCount] = useState<CountInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Tracks | null>(null);
  const [tracksError, setTracksError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resent, setResent] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const viewed = useRef(false);

  const sourceKey = source.kind === "shared" ? `s:${source.token}` : `o:${source.id}`;

  const fetchCount = useCallback(async (): Promise<CountInfo> => {
    const [kind, key] = [sourceKey.slice(0, 1), sourceKey.slice(2)];
    if (kind === "s") return (await api<{ count: CountInfo }>(`/api/v1/shared/${key}`)).count;
    const view = viewed.current ? "" : "?view=1";
    const res = await api<{ count: CountInfo }>(`/api/v1/counts/${key}${view}`);
    if (res.count.status === "done") viewed.current = true;
    return res.count;
  }, [sourceKey]);

  useEffect(() => {
    if (!sessionId || !own) return;
    api("/api/v1/checkout/confirm", { method: "POST", json: { sessionId } }).catch(() => undefined);
  }, [sessionId, own]);

  const status = count?.status;
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      fetchCount().then(
        (c) => {
          if (cancelled) return;
          setCount((prev) => keepProgress(prev, c));
          setLoadError(null);
          if (ACTIVE.has(c.status)) timer = setTimeout(run, c.status === "awaiting_payment" ? 2500 : 4000);
        },
        (error: unknown) => {
          if (cancelled) return;
          setLoadError(errorMessage(error));
          timer = setTimeout(run, 8000);
        },
      );
    };
    if (!status || ACTIVE.has(status)) run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [fetchCount, status]);

  const tracksUrl = count?.tracksUrl;
  useEffect(() => {
    if (!tracksUrl) return;
    let cancelled = false;
    fetch(tracksUrl, { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) throw new Error("We couldn't load the detailed results.");
        const data: Tracks = await r.json().catch(() => {
          throw new Error("We couldn't load the detailed results. Try reloading the page.");
        });
        if (!cancelled) setTracks(cleanTracks(data));
      })
      .catch((error: unknown) => {
        if (!cancelled) setTracksError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [tracksUrl]);

  if (loadError && !count) {
    return (
      <div className="py-16 text-center">
        <p className="text-gray-800">{loadError}</p>
        {own ? (
          <Link href="/app/counts" className={`${buttonClass("secondary")} mt-4`}>
            Back to your counts
          </Link>
        ) : (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/new" className={buttonClass("primary")}>
              Count a video
            </Link>
            <Link href="/demo" className={buttonClass("secondary")}>
              See an example report
            </Link>
          </div>
        )}
      </div>
    );
  }
  if (!count) {
    return <div className="py-16 text-center text-gray-600">Loading…</div>;
  }

  const rename = async () => {
    const name = nameDraft.trim();
    if (!name || name === count.name) {
      setRenaming(false);
      return;
    }
    try {
      const res = await api<{ count: CountInfo }>(`/api/v1/counts/${count.id}`, { method: "PATCH", json: { name } });
      setCount(res.count);
      setRenaming(false);
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const saveRegions = async (regions: Region[]) => {
    const res = await api<{ count: CountInfo }>(`/api/v1/counts/${count.id}`, { method: "PATCH", json: { regions } });
    setCount((c) => (c ? { ...c, regions: res.count.regions, removed: res.count.removed, summary: res.count.summary } : c));
  };
  const saveRemoved = async (removed: string[]) => {
    await api(`/api/v1/counts/${count.id}`, { method: "PATCH", json: { removed } });
  };
  const saveStart = async (recordedAt: string | null, timeZone: string | null) => {
    const res = await api<{ count: CountInfo }>(`/api/v1/counts/${count.id}`, { method: "PATCH", json: { recordedAt, timeZone } });
    setCount((c) => (c ? { ...c, recordedAt: res.count.recordedAt, timeZone: res.count.timeZone } : c));
  };

  const setShare = async (enabled: boolean) => {
    setShareBusy(true);
    setActionError(null);
    try {
      const res = await api<{ count: CountInfo }>(`/api/v1/counts/${count.id}/share`, { method: "POST", json: { enabled } });
      setCount((c) => (c ? { ...c, shareToken: res.count.shareToken } : c));
      if (enabled && res.count.shareToken) {
        await navigator.clipboard?.writeText(`${window.location.origin}/share/${res.count.shareToken}`).catch(() => undefined);
        setCopied(true);
      }
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setShareBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete “${count.name}”? This removes the video and results and can't be undone.`)) return;
    try {
      await api(`/api/v1/counts/${count.id}`, { method: "DELETE" });
      router.push("/app/counts");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const pay = async () => {
    try {
      const res = await api<{ checkoutUrl: string | null }>(`/api/v1/counts/${count.id}/start`, { method: "POST", json: { billing: "pay" } });
      if (res.checkoutUrl) window.location.assign(res.checkoutUrl);
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const toggleNotify = async (notify: boolean) => {
    setCount({ ...count, notify });
    await api(`/api/v1/counts/${count.id}`, { method: "PATCH", json: { notify } }).catch(() => undefined);
  };

  const resend = async () => {
    const email = session.data?.user.email;
    if (!email) return;
    await authClient.sendVerificationEmail({ email, callbackURL: `/app/counts/${count.id}` });
    setResent(true);
  };

  const ownActions = own ? (
    <>
      {!count.shareToken && (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setShare(true)} disabled={shareBusy}>
          Share link
        </button>
      )}
      <Menu label="More">
        <button type="button" className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50" onClick={remove}>
          Delete count
        </button>
      </Menu>
    </>
  ) : null;
  const shareUrl = count.shareToken && typeof window !== "undefined" ? `${window.location.origin}/share/${count.shareToken}` : null;
  const targetNames = count.targets.map((t) => plural(t));
  const targetText = capitalize(targetNames.length > 1 ? `${targetNames.slice(0, -1).join(", ")} and ${targetNames[targetNames.length - 1]}` : (targetNames[0] ?? ""));
  const done = count.status === "done";

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        {own && (
          <Link href="/app/counts" className="no-print text-sm text-gray-600 hover:text-gray-900">
            ← Your counts
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {renaming ? (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  rename();
                }}
              >
                <input className={`${inputClass} max-w-md`} value={nameDraft} maxLength={120} autoFocus onChange={(e) => setNameDraft(e.target.value)} aria-label="Name" />
                <button type="submit" className={buttonClass("primary", "md")}>
                  Save
                </button>
                <button type="button" className={buttonClass("ghost", "md")} onClick={() => setRenaming(false)}>
                  Cancel
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight sm:text-3xl">{count.name}</h1>
                {own && (
                  <button
                    type="button"
                    className="no-print text-sm text-gray-600 underline-offset-2 hover:text-gray-900 hover:underline"
                    onClick={() => {
                      setNameDraft(count.name);
                      setRenaming(true);
                    }}
                  >
                    Rename
                  </button>
                )}
              </div>
            )}
            <p className="mt-1 text-sm text-gray-600">
              {targetText}
              {count.durationSeconds ? ` · ${formatDuration(count.durationSeconds)} of video` : ""}
              {count.detail === "high" ? " · Small or distant objects" : ""}
              {count.finishedAt ? ` · Counted ${formatDay(count.finishedAt)}` : ` · Created ${formatDate(count.createdAt)}`}
            </p>
          </div>
        </div>
        {own && shareUrl && (
          <div className="no-print flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
            <span className="text-gray-700">Anyone with this link can see these results:</span>
            <input readOnly value={shareUrl} className="h-8 min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 text-sm" onFocus={(e) => e.target.select()} aria-label="Share link" />
            <button
              type="button"
              className={buttonClass("secondary", "sm")}
              onClick={() => {
                navigator.clipboard?.writeText(shareUrl).then(() => setCopied(true), () => undefined);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setShare(false)} disabled={shareBusy}>
              Turn off link
            </button>
          </div>
        )}
        {actionError && (
          <p role="alert" className="text-sm text-red-700">
            {actionError}
          </p>
        )}
      </header>

      {count.status === "draft" && (
        <div className="rounded-lg border border-gray-200 p-6">
          <p className="font-medium">This count hasn&apos;t started yet.</p>
          <Link href={`/new?draft=${count.id}`} className={`${buttonClass("primary")} mt-4`}>
            Finish setting it up
          </Link>
        </div>
      )}

      {count.status === "awaiting_payment" && (
        <div className="rounded-lg border border-gray-200 p-6">
          {paid ? (
            <p className="font-medium">Confirming your payment…</p>
          ) : (
            <>
              <p className="font-medium">Waiting for payment</p>
              <p className="mt-1 text-sm text-gray-600">
                This count starts as soon as you pay{count.amountCents ? ` ${formatCents(count.amountCents)}` : ""}.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={buttonClass("primary")} onClick={pay}>
                  Pay and start
                </button>
                <Link href={`/new?draft=${count.id}`} className={buttonClass("secondary")}>
                  Change settings
                </Link>
              </div>
            </>
          )}
        </div>
      )}

      {(count.status === "queued" || count.status === "running") && (
        <div className="rounded-lg border border-gray-200 p-5 sm:p-6" aria-live="polite">
          <p className="font-medium">
            {count.status === "queued" ? "Waiting to start" : (STEP_TEXT[count.step ?? ""] ?? "Counting")}
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200">
            <div
              className={`h-full rounded-full bg-accent transition-[width] duration-700 ${count.status === "queued" ? "w-1/12 animate-pulse" : ""}`}
              style={count.status === "running" ? { width: `${Math.max(4, Math.round(overallProgress(count) * 100))}%` } : undefined}
            />
          </div>
          {timeLeft(count) && <p className="mt-2 text-sm text-gray-800">{timeLeft(count)}</p>}
          <p className="mt-3 text-sm text-gray-600">
            You can close this page.
            {count.notify ? " We'll email you when your results are ready." : ""}
          </p>
          {own && (
            <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={count.notify} onChange={(e) => toggleNotify(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
              Email me when it&apos;s done
            </label>
          )}
          {own && session.data?.user && !session.data.user.emailVerified && (
            <div className="mt-4 rounded-md bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              <p>
                Confirm your email address while you wait, so you can see the results when they&apos;re ready. We sent a link to {session.data.user.email}.
              </p>
              <button type="button" className="mt-1 font-medium underline" onClick={resend} disabled={resent}>
                {resent ? "Sent. Check your inbox." : "Send the link again"}
              </button>
            </div>
          )}
        </div>
      )}

      {count.status === "failed" && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-5 sm:p-6">
          <p className="font-medium text-red-900">This count didn&apos;t finish</p>
          <p className="mt-1 text-sm text-red-900">{count.error ?? "Something went wrong while counting."}</p>
          <p className="mt-2 text-sm text-red-900">
            {count.billing === "pay"
              ? count.refunded
                ? "Your payment was refunded."
                : "Your payment will be refunded."
              : `The ${formatMinutes(count.billableMinutes)} it would have used were returned to your account.`}
          </p>
          {own && (
            <Link href={`/new?draft=${count.id}`} className={`${buttonClass("secondary")} mt-4`}>
              Try again with the same video
            </Link>
          )}
        </div>
      )}

      {done && count.locked && (
        <div className="rounded-lg border border-gray-200 p-5 sm:p-6">
          <p className="font-medium">Your results are ready</p>
          <p className="mt-1 text-gray-700">
            Confirm your email address to see them. We sent a link to {session.data?.user.email ?? "your inbox"}.
          </p>
          <button type="button" className={`${buttonClass("secondary")} mt-4`} onClick={resend} disabled={resent}>
            {resent ? "Sent. Check your inbox." : "Send the link again"}
          </button>
        </div>
      )}

      {done && !count.locked && (
        <>
          {tracks ? (
            <CountResults
              count={count}
              tracks={tracks}
              editable={own}
              onSaveRegions={own ? saveRegions : undefined}
              onSaveRemoved={own ? saveRemoved : undefined}
              onSaveStart={own ? saveStart : undefined}
              actions={ownActions}
              shareQuery={source.kind === "shared" ? `&share=${source.token}` : ""}
            />
          ) : (
            <p className="py-10 text-center text-gray-600">{tracksError ?? "Loading results…"}</p>
          )}
          {own && (
            <p className="no-print border-t border-gray-200 pt-4 text-sm text-gray-600">
              {count.mediaDeleted
                ? "The video was deleted on schedule. The counts, tables and downloads stay in your account."
                : count.expiresAt
                  ? `We keep the video until ${formatDay(count.expiresAt)}. The counts, tables and downloads stay in your account.`
                  : "The counts, tables and downloads stay in your account."}
            </p>
          )}
        </>
      )}
      {footer}
    </div>
  );
};

const overallProgress = (count: CountInfo): number => {
  const weights: Record<string, [number, number]> = {
    downloading: [0, 0.08],
    detecting: [0.08, 0.85],
    encoding: [0.85, 0.95],
    saving: [0.95, 1],
  };
  const [from, to] = weights[count.step ?? ""] ?? [0, 0.05];
  return from + (to - from) * Math.min(1, Math.max(0, count.progress));
};

const timeLeft = (count: CountInfo): string | null => {
  if (count.status !== "running" || !count.startedAt) return null;
  const done = overallProgress(count);
  if (done < 0.15) return null;
  const elapsed = (Date.now() - new Date(count.startedAt).getTime()) / 1000;
  const left = (elapsed * (1 - done)) / done;
  if (left < 60) return "Less than a minute left";
  const minutes = Math.round(left / 60);
  return `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
};

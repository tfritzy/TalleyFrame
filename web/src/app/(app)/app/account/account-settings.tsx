"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass, cardClass, inputClass, labelClass } from "@/components/ui";

interface Props {
  email: string;
  name: string;
  emailVerified: boolean;
}

interface KeyRow {
  id: string;
  name: string | null;
  start: string | null;
  createdAt: Date | string;
}

const Section = ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
  <section className={`${cardClass} p-5 sm:p-6`}>
    <h2 className="text-base font-semibold">{title}</h2>
    {description && <p className="mt-1 text-sm text-gray-600">{description}</p>}
    <div className="mt-4">{children}</div>
  </section>
);

const signInMethod = (providers: string[]) => {
  const names = [providers.includes("google") && "Google", providers.includes("github") && "GitHub"].filter((n): n is string => Boolean(n));
  if (names.length === 0) return "You sign in with a code we email you.";
  return `You sign in with ${names.join(" or ")}.`;
};

export const AccountSettings = ({ email, name, emailVerified }: Props) => {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(name);
  const [nameStatus, setNameStatus] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [providers, setProviders] = useState<string[]>([]);
  const [resetSent, setResetSent] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [keys, setKeys] = useState<KeyRow[] | null>(null);
  const [keyName, setKeyName] = useState("");
  const [newKey, setNewKey] = useState<{ id: string; key: string } | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    authClient.listAccounts().then(({ data }) => {
      if (!cancelled && data) {
        setHasPassword(data.some((a) => a.providerId === "credential"));
        setProviders(data.map((a) => a.providerId));
      }
    });
    authClient.apiKey.list().then(({ data }) => {
      if (!cancelled && data) setKeys(data.apiKeys);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    const { error } = await authClient.updateUser({ name: displayName.trim() });
    setNameStatus(error ? (error.message ?? "We couldn't save your name.") : "Saved.");
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    if (error) {
      setPasswordStatus({
        ok: false,
        text: error.code === "INVALID_PASSWORD" ? "Your current password isn't right." : (error.message ?? "We couldn't change your password."),
      });
      return;
    }
    setCurrent("");
    setNext("");
    setPasswordStatus({ ok: true, text: "Password changed. Other devices were signed out." });
  };

  const sendReset = async () => {
    await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setResetSent(true);
  };

  const createKey = async (e: FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    const { data, error } = await authClient.apiKey.create({ name: keyName.trim() || "API key" });
    if (error || !data) {
      setKeyError(error?.message ?? "We couldn't create a key.");
      return;
    }
    setNewKey({ id: data.id, key: data.key });
    setKeyName("");
    const list = await authClient.apiKey.list();
    if (list.data) setKeys(list.data.apiKeys);
  };

  const deleteKey = async (id: string) => {
    if (!window.confirm("Delete this key? Anything using it will stop working.")) return;
    await authClient.apiKey.delete({ keyId: id });
    setKeys((k) => (k ? k.filter((x) => x.id !== id) : k));
    setNewKey((k) => (k?.id === id ? null : k));
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    const { error } = await authClient.deleteUser({ callbackURL: "/" });
    if (error) {
      setDeleting(false);
      setDeleteError(
        error.code === "SESSION_EXPIRED" || error.status === 400
          ? "For your security, sign out and sign in again, then delete your account."
          : (error.message ?? "We couldn't delete your account."),
      );
      return;
    }
    router.replace("/");
    router.refresh();
  };

  const signOut = async () => {
    await authClient.signOut();
    router.replace("/");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <button type="button" className={buttonClass("secondary", "sm")} onClick={signOut}>
          Sign out
        </button>
      </div>

      <Section title="Profile">
        <dl className="mb-4 text-sm">
          <dt className="text-gray-600">Email</dt>
          <dd className="mt-0.5 flex flex-wrap items-center gap-2">
            {email}
            {emailVerified ? (
              <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">Confirmed</span>
            ) : (
              <button
                type="button"
                className="text-accent hover:underline"
                disabled={verifySent}
                onClick={async () => {
                  await authClient.sendVerificationEmail({ email, callbackURL: "/app/counts" });
                  setVerifySent(true);
                }}
              >
                {verifySent ? "Confirmation email sent" : "Send confirmation email"}
              </button>
            )}
          </dd>
        </dl>
        <form onSubmit={saveName} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="name" className={labelClass}>
              Name
            </label>
            <input id="name" className={inputClass} value={displayName} maxLength={80} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <button type="submit" className={buttonClass("secondary", "md")}>
            Save
          </button>
        </form>
        {nameStatus && <p className="mt-2 text-sm text-gray-600">{nameStatus}</p>}
      </Section>

      <Section title="Password">
        {hasPassword === null ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : hasPassword === false ? (
          <div className="text-sm text-gray-700">
            <p>{signInMethod(providers)} To also sign in with a password, we can email you a link to set one.</p>
            <button type="button" className={`${buttonClass("secondary", "sm")} mt-3`} onClick={sendReset} disabled={resetSent}>
              {resetSent ? "Email sent" : "Email me a link"}
            </button>
          </div>
        ) : (
          <form onSubmit={changePassword} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="current" className={labelClass}>
                Current password
              </label>
              <input id="current" type="password" autoComplete="current-password" required className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="new" className={labelClass}>
                New password
              </label>
              <input id="new" type="password" autoComplete="new-password" minLength={10} required className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} />
            </div>
            {passwordStatus && <p className={`text-sm ${passwordStatus.ok ? "text-green-800" : "text-red-700"}`}>{passwordStatus.text}</p>}
            <button type="submit" className={buttonClass("secondary", "md")}>
              Change password
            </button>
          </form>
        )}
      </Section>

      <Section title="API keys" description="Use a key to upload videos and get counts from your own code. Counts made with a key use your plan's minutes.">
        {newKey && (
          <div className="mb-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm">
            <p className="font-medium text-green-900">Copy your new key now. You won&apos;t see it again.</p>
            <div className="mt-2 flex gap-2">
              <input readOnly value={newKey.key} className="h-9 min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 font-mono text-xs" onFocus={(e) => e.target.select()} aria-label="New API key" />
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => navigator.clipboard?.writeText(newKey.key)}>
                Copy
              </button>
            </div>
          </div>
        )}
        {keys && keys.length > 0 && (
          <ul className="mb-4 divide-y divide-gray-200 rounded-md border border-gray-200 text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{k.name ?? "API key"}</p>
                  <p className="font-mono text-xs text-gray-500">
                    {k.start ?? "tf_"}… · created {new Date(k.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                </div>
                <button type="button" className="text-sm text-red-700 hover:underline" onClick={() => deleteKey(k.id)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={createKey} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="key-name" className={labelClass}>
              Key name
            </label>
            <input id="key-name" className={inputClass} placeholder="Traffic dashboard" value={keyName} maxLength={60} onChange={(e) => setKeyName(e.target.value)} />
          </div>
          <button type="submit" className={buttonClass("secondary", "md")}>
            Create key
          </button>
        </form>
        {keyError && <p className="mt-2 text-sm text-red-700">{keyError}</p>}
        <p className="mt-3 text-sm">
          <Link href="/docs/api" className="text-accent hover:underline">
            Read the API guide
          </Link>
        </p>
      </Section>

      <Section title="Delete account" description="This deletes your videos, counts and API keys and cancels any subscription. It can't be undone.">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="confirm-delete" className={labelClass}>
              Type DELETE to confirm
            </label>
            <input id="confirm-delete" className={`${inputClass} max-w-xs`} value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} autoComplete="off" />
          </div>
          {deleteError && <p className="text-sm text-red-700">{deleteError}</p>}
          <button type="button" className={buttonClass("danger", "md")} disabled={confirmDelete !== "DELETE" || deleting} onClick={deleteAccount}>
            {deleting ? "Deleting…" : "Delete my account"}
          </button>
        </div>
      </Section>
    </div>
  );
};

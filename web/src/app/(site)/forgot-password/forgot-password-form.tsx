"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

export const ForgotPasswordForm = () => {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
    setBusy(false);
    if (err && err.status === 429) {
      setError("Too many tries. Wait a few minutes and try again.");
      return;
    }
    setSent(true);
  };

  if (sent) {
    return (
      <div className="space-y-4">
        <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-900">
          If there&apos;s an account for {email.trim()}, a reset link is on its way. It works for one hour.
        </p>
        <p className="text-sm text-gray-600">
          Nothing after a few minutes? Check your spam folder, or{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => setSent(false)}>
            try another email
          </button>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input id="email" type="email" required autoComplete="email" inputMode="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <p className="text-center text-sm">
        <Link href="/sign-in" className="text-accent hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
};

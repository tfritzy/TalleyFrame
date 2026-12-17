"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

export const ResetPasswordForm = ({ token }: { token: string }) => {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.resetPassword({ newPassword: password, token });
    setBusy(false);
    if (err) {
      setError(err.code === "INVALID_TOKEN" ? "This link has expired. Ask for a new one." : (err.message ?? "We couldn't change your password."));
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-900">Your password is changed. Other devices were signed out.</p>
        <Link href="/sign-in" className={`${buttonClass("primary", "lg")} w-full`}>
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="password" className={labelClass}>
          New password
        </label>
        <div className="relative">
          <input
            id="password"
            type={show ? "text" : "password"}
            required
            minLength={10}
            autoComplete="new-password"
            className={`${inputClass} pr-16`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" className="absolute inset-y-0 right-0 px-3 text-sm text-gray-600 hover:text-gray-900" onClick={() => setShow((s) => !s)}>
            {show ? "Hide" : "Show"}
          </button>
        </div>
        <p className="text-sm text-gray-500">At least 10 characters.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}{" "}
          {error.startsWith("This link") && (
            <Link href="/forgot-password" className="underline">
              Send a new link
            </Link>
          )}
        </p>
      )}
      <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy}>
        {busy ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
};

"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass, inputClass, labelClass } from "../ui";
import { SocialButtons } from "./social-buttons";

export type AuthMode = "sign-up" | "sign-in";

interface Props {
  mode: AuthMode;
  providers: string[];
  next: string;
  onModeChange?: (mode: AuthMode) => void;
  onSuccess?: () => void;
  initialError?: string | null;
}

const nameFromEmail = (email: string): string => {
  const local = email.split("@")[0] ?? "";
  const words = local.replace(/[._\-+0-9]+/g, " ").trim();
  return words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : "Tallyframe user";
};

export const AuthForm = ({ mode, providers, next, onModeChange, onSuccess, initialError = null }: Props) => {
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const signUp = mode === "sign-up";

  const done = () => {
    if (onSuccess) onSuccess();
    else window.location.assign(next);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result = signUp
      ? await authClient.signUp.email({ email: email.trim(), password, name: nameFromEmail(email.trim()), callbackURL: next })
      : await authClient.signIn.email({ email: email.trim(), password, callbackURL: next, rememberMe: true });
    if (result.error) {
      setBusy(false);
      const code = result.error.code ?? "";
      if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
        setError("There's already an account with this email. Sign in instead.");
      } else if (code === "INVALID_EMAIL_OR_PASSWORD") {
        setError("That email and password don't match. Check them or reset your password.");
      } else if (code === "PASSWORD_TOO_SHORT") {
        setError("Use at least 8 characters for your password.");
      } else if (result.error.status === 429) {
        setError("Too many tries. Wait a minute and try again.");
      } else {
        setError(result.error.message ?? "That didn't work. Try again.");
      }
      return;
    }
    done();
  };

  const switchMode = (m: AuthMode) => {
    setError(null);
    onModeChange?.(m);
  };

  return (
    <div className="space-y-5">
      <SocialButtons providers={providers} callbackURL={next} onError={setError} />
      {providers.length > 0 && (
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <span className="h-px flex-1 bg-gray-200" />
          or use email
          <span className="h-px flex-1 bg-gray-200" />
        </div>
      )}
      <form onSubmit={submit} className="space-y-4" noValidate={false}>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-email`} className={labelClass}>
            Email
          </label>
          <input
            id={`${id}-email`}
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${id}-password`} className={labelClass}>
              Password
            </label>
            {!signUp && (
              <Link href="/forgot-password" className="text-sm text-accent hover:underline">
                Forgot password?
              </Link>
            )}
          </div>
          <div className="relative">
            <input
              id={`${id}-password`}
              type={showPassword ? "text" : "password"}
              required
              minLength={signUp ? 10 : undefined}
              autoComplete={signUp ? "new-password" : "current-password"}
              className={`${inputClass} pr-16`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 px-3 text-sm text-gray-600 hover:text-gray-900"
              onClick={() => setShowPassword((s) => !s)}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          {signUp && <p className="text-sm text-gray-500">At least 10 characters.</p>}
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy}>
          {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="text-center text-sm text-gray-600">
        {signUp ? "Already have an account? " : "New to Tallyframe? "}
        {onModeChange ? (
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => switchMode(signUp ? "sign-in" : "sign-up")}>
            {signUp ? "Sign in" : "Create an account"}
          </button>
        ) : (
          <Link href={`${signUp ? "/sign-in" : "/sign-up"}?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">
            {signUp ? "Sign in" : "Create an account"}
          </Link>
        )}
      </p>
      {signUp && (
        <p className="text-center text-xs text-gray-500">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      )}
    </div>
  );
};

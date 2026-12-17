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
  const [method, setMethod] = useState<"password" | "code">("password");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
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
        setError("Use at least 10 characters for your password.");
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

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    const address = email.trim();
    setError(null);
    setBusy(true);
    const result = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" });
    setBusy(false);
    if (result.error) {
      setError(result.error.status === 429 ? "Too many codes asked for. Wait a few minutes and try again." : "We couldn't send a code to that address. Check it and try again.");
      return;
    }
    setCode("");
    setCodeSentTo(address);
  };

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!codeSentTo) return;
    setError(null);
    setBusy(true);
    const result = await authClient.signIn.emailOtp({ email: codeSentTo, otp: code.trim(), name: nameFromEmail(codeSentTo) });
    if (result.error) {
      setBusy(false);
      const errorCode = result.error.code ?? "";
      if (errorCode === "OTP_EXPIRED") setError("That code has expired. Send a new one.");
      else if (errorCode === "TOO_MANY_ATTEMPTS") setError("Too many wrong tries. Send a new code.");
      else if (result.error.status === 429) setError("Too many tries. Wait a minute and try again.");
      else setError("That code isn't right. Check the latest email from us and try again.");
      return;
    }
    done();
  };

  const switchMethod = (m: "password" | "code") => {
    setError(null);
    setCodeSentTo(null);
    setCode("");
    setMethod(m);
  };

  const errorBox = error && (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
      {error}
    </p>
  );

  const emailField = (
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
  );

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
      {method === "password" && (
        <form onSubmit={submit} className="space-y-4" noValidate={false}>
          {emailField}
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
          {errorBox}
          <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy}>
            {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
          </button>
        </form>
      )}
      {method === "code" && !codeSentTo && (
        <form onSubmit={sendCode} className="space-y-4">
          {emailField}
          {errorBox}
          <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      )}
      {method === "code" && codeSentTo && (
        <form onSubmit={submitCode} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-code`} className={labelClass}>
              Code
            </label>
            <input
              id={`${id}-code`}
              type="text"
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              className={`${inputClass} tracking-widest`}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
            <p className="text-sm text-gray-500">We sent a 6-digit code to {codeSentTo}. It works for 10 minutes.</p>
          </div>
          {errorBox}
          <button type="submit" className={`${buttonClass("primary", "lg")} w-full`} disabled={busy || code.length !== 6}>
            {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
          </button>
          <div className="flex justify-between text-sm">
            <button type="button" className="text-accent hover:underline" onClick={() => switchMethod("code")}>
              Use a different email
            </button>
            <button type="button" className="text-accent hover:underline" disabled={busy} onClick={() => void sendCode()}>
              Send a new code
            </button>
          </div>
        </form>
      )}
      <p className="text-center text-sm">
        <button type="button" className="text-accent hover:underline" onClick={() => switchMethod(method === "password" ? "code" : "password")}>
          {method === "password" ? (signUp ? "Sign up with an emailed code instead" : "Email me a sign-in code instead") : signUp ? "Sign up with a password instead" : "Sign in with a password instead"}
        </button>
      </p>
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

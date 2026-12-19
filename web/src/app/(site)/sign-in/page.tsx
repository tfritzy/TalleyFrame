import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { enabledSocialProviders } from "@/lib/auth";
import { currentUser } from "@/lib/server/actor";
import { safeNext } from "@/lib/server/next-path";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

const ERRORS: Record<string, string> = {
  social: "That sign-in didn't work. Try again, or use your email and password.",
  account_not_linked: "This email already has an account. Sign in with your password, then you can use Google, GitHub or Microsoft next time.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  await connection();
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await currentUser()) redirect(next);
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? ERRORS.social) : null;
  return (
    <AuthCard title="Sign in">
      <AuthForm mode="sign-in" providers={enabledSocialProviders()} next={next} initialError={error} />
    </AuthCard>
  );
}

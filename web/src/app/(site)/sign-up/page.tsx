import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { enabledSocialProviders } from "@/lib/auth";
import { currentUser } from "@/lib/server/actor";
import { safeNext } from "@/lib/server/next-path";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a free Tallyframe account. 15 free minutes of video every month.",
};

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  await connection();
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await currentUser()) redirect(next);
  return (
    <AuthCard title="Create your account" description="Free to start. 15 minutes of video every month, no card needed.">
      <AuthForm mode="sign-up" providers={enabledSocialProviders()} next={next} />
    </AuthCard>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { enabledSocialProviders } from "@/lib/auth";
import { findUseCase } from "@/lib/content/use-cases";
import { NewCount } from "./new-count";

export const metadata: Metadata = {
  title: "Count a video",
  description: "Upload a video, choose what to count and where, and see a preview before you start.",
  robots: { index: false },
};

export default async function NewCountPage({ searchParams }: PageProps<"/new">) {
  await connection();
  const params = await searchParams;
  const draft = typeof params.draft === "string" ? params.draft : null;
  const useCase = typeof params.for === "string" ? findUseCase(params.for) : undefined;
  return <NewCount providers={enabledSocialProviders()} draftId={draft} retry={params.retry === "1"} preset={useCase?.picker} />;
}

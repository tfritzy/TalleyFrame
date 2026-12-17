import type { Metadata } from "next";
import { connection } from "next/server";
import { enabledSocialProviders } from "@/lib/auth";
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
  const sample = process.env.TEST_SAMPLES === "1" && typeof params.sample === "string" && /^[a-z0-9-]+\.mp4$/.test(params.sample) ? params.sample : null;
  const sampleUrl = sample ? `https://raw.githubusercontent.com/intel-iot-devkit/sample-videos/master/${sample}` : null;
  return <NewCount providers={enabledSocialProviders()} draftId={draft} retry={params.retry === "1"} sampleUrl={sampleUrl} />;
}

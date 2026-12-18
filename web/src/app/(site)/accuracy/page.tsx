import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "What counts well and what doesn't",
  description: "How accurate Tallyframe is on real videos we counted by hand, and the kinds of video it doesn't count well.",
};

export default function AccuracyPage() {
  return (
    <LegalPage title="What counts well and what doesn't" updated="December 18, 2026">
      <p>
        We test Tallyframe on real videos where a person counted every crossing by hand first. This page lists what those tests
        found, including where it falls short. Every count also comes with a playback, so you can check any number yourself.
      </p>

      <h2>What counts well</h2>
      <ul>
        <li>
          Cars and trucks passing a still security camera: 63 crossings, all counted, plus one extra count. That includes 12 cars on
          a thermal camera at night.
        </li>
        <li>People walking past a still security camera in daylight: 35 of 39 crossings counted.</li>
      </ul>

      <h2>What doesn&apos;t count well</h2>
      <ul>
        <li>
          People walking side by side. Two people who cross the line together are sometimes counted as one. This caused half of
          the missed people in our daylight security tests.
        </li>
        <li>
          People on low-resolution thermal cameras. On a 352×240 thermal camera, almost all of 17 walkers were missed. Cars on
          thermal cameras counted fine.
        </li>
        <li>
          Low-resolution or low frame rate video. When we shrank clear street videos to 640×360 at 8 frames a second, 4 of 16
          crossings came out wrong.
        </li>
        <li>
          Some walkway videos are over-counted. On one with 9 people crossing, the count came out at 12.
        </li>
        <li>
          Straight-down drone or aerial footage. Cars seen from directly above are usually missed, so this isn&apos;t supported.
        </li>
        <li>
          Moving cameras. Lines stay in the same place on the screen, so video from a camera that pans, shakes or is handheld gives
          wrong counts.
        </li>
      </ul>

      <h2>Not tested yet</h2>
      <ul>
        <li>
          Crowds where people stand or wait on the line, like a busy lobby. We couldn&apos;t count these reliably by hand either, so
          we can&apos;t say how well Tallyframe does.
        </li>
      </ul>

      <h2>Getting the best count</h2>
      <ul>
        <li>Use a camera mounted high and angled down at the scene, and keep it still.</li>
        <li>Put the line where things are clearly visible on both sides, away from poles, signs and parked cars.</li>
        <li>Upload the highest quality copy of the video you have.</li>
      </ul>
      <p>
        You can see a preview of what Tallyframe finds before any count runs, and your first minute is free.{" "}
        <Link href="/new" className="text-accent hover:underline">
          Try a video
        </Link>
        .
      </p>
    </LegalPage>
  );
}

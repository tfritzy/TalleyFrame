"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-gray-600">This page hit a problem on our side. Your videos and counts are safe.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" className={buttonClass("primary", "md")} onClick={reset}>
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary", "md")}>
          Go to the home page
        </Link>
      </div>
    </main>
  );
}

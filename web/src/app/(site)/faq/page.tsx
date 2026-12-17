import type { Metadata } from "next";
import Link from "next/link";
import { FAQS } from "@/lib/content/faq";

export const metadata: Metadata = {
  title: "Questions and answers",
  description: "What Tallyframe counts, how accurate it is, how minutes are counted, and how long we keep your video.",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="text-3xl font-semibold tracking-tight">Questions and answers</h1>
      <div className="mt-8 divide-y divide-gray-200 border-y border-gray-200">
        {FAQS.map((f) => (
          <details key={f.q} className="group py-4">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-medium">
              {f.q}
              <span className="mt-0.5 text-gray-400 transition-transform group-open:rotate-45" aria-hidden="true">
                +
              </span>
            </summary>
            <p className="mt-2 text-gray-700">{f.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-8 text-gray-600">
        Didn&apos;t find your answer? Email{" "}
        <a href="mailto:support@tallyframe.app" className="text-accent hover:underline">
          support@tallyframe.app
        </a>{" "}
        or{" "}
        <Link href="/new" className="text-accent hover:underline">
          try a video for free
        </Link>
        .
      </p>
    </div>
  );
}

import Link from "next/link";
import { CENTS_PER_HOUR, FREE_MONTHLY_MINUTES, formatCents } from "@/lib/core/plans";
import { buttonClass, cardClass } from "@/components/ui";

const Check = () => (
  <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 flex-none text-accent" aria-hidden="true">
    <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m3.5 8.5 3 3 6-7" />
  </svg>
);

const Feature = ({ children }: { children: React.ReactNode }) => (
  <li className="flex gap-2">
    <Check />
    <span>{children}</span>
  </li>
);

export const PlanCards = () => (
  <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
    <div className={`${cardClass} flex flex-col p-6`}>
      <h3 className="font-semibold">Every month</h3>
      <p className="mt-4">
        <span className="text-3xl font-semibold">Free</span>
      </p>
      <p className="mt-1 text-sm text-gray-600">for your first {FREE_MONTHLY_MINUTES === 60 ? "hour" : `${FREE_MONTHLY_MINUTES} minutes`} of video</p>
      <ul className="mt-4 flex-1 space-y-2 text-sm text-gray-700">
        <Feature>No card needed</Feature>
        <Feature>Full report, playback and CSV</Feature>
        <Feature>Change lines later at no cost</Feature>
      </ul>
      <Link href="/new" className={`${buttonClass("secondary", "md")} mt-6 w-full`}>
        Count a video free
      </Link>
    </div>
    <div className={`${cardClass} flex flex-col border-accent p-6 ring-1 ring-accent`}>
      <h3 className="font-semibold">After that</h3>
      <p className="mt-4">
        <span className="text-3xl font-semibold">{formatCents(CENTS_PER_HOUR)}</span>
        <span className="text-gray-600"> per hour of video</span>
      </p>
      <p className="mt-1 text-sm text-gray-600">paid when you start a count</p>
      <ul className="mt-4 flex-1 space-y-2 text-sm text-gray-700">
        <Feature>No plan or subscription</Feature>
        <Feature>Videos up to 24 hours long</Feature>
        <Feature>Refunded automatically if a count fails</Feature>
      </ul>
      <Link href="/new" className={`${buttonClass("primary", "md")} mt-6 w-full`}>
        Count a video
      </Link>
    </div>
  </div>
);

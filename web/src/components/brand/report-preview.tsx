"use client";

import Link from "next/link";
import { CountView } from "@/components/results/count-view";
import { BrandLogo } from "./brand-logo";

export const ReportPreview = ({ id, share }: { id: string | null; share: string | null }) => (
  <>
    <header className="border-b border-gray-200">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
        <Link href="/preview/landing" aria-label="Tallyframe home">
          <BrandLogo />
        </Link>
        <nav className="hidden gap-5 text-[15px] text-gray-700 sm:flex" aria-label="Main">
          <span className="font-medium text-gray-900">Counts</span>
          <span>Billing</span>
          <span>Account</span>
        </nav>
        <Link href="/new" className="ml-auto flex h-10 items-center rounded-md bg-accent px-4 text-[15px] font-semibold hover:bg-accent-dark">
          New count
        </Link>
      </div>
    </header>
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      {share ? <CountView source={{ kind: "shared", token: share }} /> : id ? <CountView source={{ kind: "own", id }} /> : <p>Pick a count.</p>}
    </main>
  </>
);

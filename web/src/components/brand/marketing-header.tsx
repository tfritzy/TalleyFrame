import Link from "next/link";
import { BrandLogo } from "./brand-logo";

export const MarketingHeader = () => (
  <header className="border-b border-gray-200">
    <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
      <Link href="/preview/landing" aria-label="Tallyframe home">
        <BrandLogo />
      </Link>
      <nav className="hidden items-center gap-6 text-[15px] text-gray-700 md:flex" aria-label="Main">
        <Link href="/preview/report" className="hover:text-gray-900">
          Sample report
        </Link>
        <Link href="/accuracy" className="hover:text-gray-900">
          Accuracy
        </Link>
        <Link href="/pricing" className="hover:text-gray-900">
          Pricing
        </Link>
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <Link href="/sign-in" className="hidden h-10 items-center px-3 text-[15px] text-gray-700 hover:text-gray-900 sm:flex">
          Sign in
        </Link>
        <Link href="/new" className="flex h-10 items-center rounded-md bg-accent px-4 text-[15px] font-semibold hover:bg-accent-dark">
          Count a video
        </Link>
      </div>
    </div>
  </header>
);

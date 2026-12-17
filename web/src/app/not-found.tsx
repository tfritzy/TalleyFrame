import Link from "next/link";
import { Logo } from "@/components/logo";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4">
          <Logo />
        </div>
      </header>
      <main className="mx-auto flex max-w-md flex-1 flex-col justify-center px-4 py-16 text-center">
        <p className="text-sm font-medium text-gray-500">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">We couldn&apos;t find that page</h1>
        <p className="mt-2 text-gray-600">The link may be old, or the count may have been deleted or unshared.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className={buttonClass("secondary", "md")}>
            Go to the home page
          </Link>
          <Link href="/app/counts" className={buttonClass("primary", "md")}>
            Your counts
          </Link>
        </div>
      </main>
    </div>
  );
}

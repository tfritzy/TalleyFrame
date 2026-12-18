import Link from "next/link";
import { USE_CASES } from "@/lib/content/use-cases";
import { Logo } from "./logo";

export const SiteFooter = () => (
  <footer className="no-print mt-auto border-t border-gray-200 bg-paper">
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 md:grid-cols-4">
      <div>
        <Logo />
        <p className="mt-3 text-gray-600">Counts of cars, people and more from your own video.</p>
      </div>
      <div>
        <p className="font-medium text-gray-900">Uses</p>
        <ul className="mt-2 space-y-2 text-gray-600">
          {USE_CASES.map((u) => (
            <li key={u.slug}>
              <Link href={`/uses/${u.slug}`} className="hover:text-gray-900">
                {u.short}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium text-gray-900">Product</p>
        <ul className="mt-2 space-y-2 text-gray-600">
          <li><Link href="/demo" className="hover:text-gray-900">Example report</Link></li>
          <li><Link href="/benchmark" className="hover:text-gray-900">Accuracy</Link></li>
          <li><Link href="/pricing" className="hover:text-gray-900">Pricing</Link></li>
          <li><Link href="/faq" className="hover:text-gray-900">FAQ</Link></li>
          <li><Link href="/docs/api" className="hover:text-gray-900">API</Link></li>
          <li><a href="https://github.com/tfritzy/TalleyFrame" className="hover:text-gray-900">Source code</a></li>
        </ul>
      </div>
      <div>
        <p className="font-medium text-gray-900">Company</p>
        <ul className="mt-2 space-y-2 text-gray-600">
          <li><a href="mailto:support@tallyframe.app" className="hover:text-gray-900">support@tallyframe.app</a></li>
          <li><Link href="/terms" className="hover:text-gray-900">Terms</Link></li>
          <li><Link href="/privacy" className="hover:text-gray-900">Privacy</Link></li>
        </ul>
      </div>
    </div>
    <div className="border-t border-gray-200">
      <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-gray-500">© 2026 Tallyframe</p>
    </div>
  </footer>
);

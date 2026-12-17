"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonClass } from "./ui";

const siteLinks = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/faq", label: "FAQ" },
];

const appLinks = [
  { href: "/app/counts", label: "Counts" },
  { href: "/app/billing", label: "Billing" },
  { href: "/app/account", label: "Account" },
];

export const HeaderNav = () => {
  const { data, isPending } = authClient.useSession();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const signedIn = Boolean(data?.user);
  const links = signedIn ? appLinks : siteLinks;
  return (
    <>
      <nav className={`hidden items-center gap-1 md:flex ${isPending ? "invisible" : ""}`} aria-label="Main">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100">
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        {isPending ? (
          <span className="h-8 w-24" />
        ) : signedIn ? (
          path !== "/new" && (
            <Link href="/new" className={buttonClass("primary", "sm")}>
              New count
            </Link>
          )
        ) : (
          <>
            <Link href="/sign-in" className="hidden rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 sm:block">
              Sign in
            </Link>
            <Link href="/new" className={buttonClass("primary", "sm")}>
              Count a video
            </Link>
          </>
        )}
        <button
          type="button"
          className="rounded-md p-2 text-gray-700 hover:bg-gray-100 md:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sr-only">Menu</span>
          <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
            {open ? (
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            ) : (
              <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>
      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-14 z-40 border-b border-gray-200 bg-white px-4 py-2 shadow-sm md:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-gray-800">
              {l.label}
            </Link>
          ))}
          {!signedIn && (
            <Link href="/sign-in" onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-gray-800">
              Sign in
            </Link>
          )}
        </div>
      )}
    </>
  );
};

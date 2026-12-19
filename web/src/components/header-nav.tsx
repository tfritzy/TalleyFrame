"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { buttonClass } from "./ui";

const siteLinks = [
  { href: "/demo", label: "Example report" },
  { href: "/benchmark", label: "Accuracy" },
  { href: "/pricing", label: "Pricing" },
  { href: "/faq", label: "FAQ" },
];

export const HeaderNav = ({ pending }: { pending: boolean }) => {
  const [open, setOpen] = useState(false);
  const links = siteLinks;
  return (
    <>
      <nav className={`hidden items-center gap-1 md:flex ${pending ? "invisible" : ""}`} aria-label="Main">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100">
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        {pending ? (
          <span className="h-8 w-24" />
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
          {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-14 z-40 border-b border-gray-200 bg-white px-4 py-2 shadow-sm md:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-gray-800">
              {l.label}
            </Link>
          ))}
          <Link href="/sign-in" onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-gray-800">
            Sign in
          </Link>
        </div>
      )}
    </>
  );
};

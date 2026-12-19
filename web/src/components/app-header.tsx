"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";
import { buttonClass } from "./ui";

const links = [
  { href: "/app/counts", label: "Counts" },
  { href: "/app/billing", label: "Billing" },
  { href: "/app/account", label: "Account" },
];

export const AppHeader = () => {
  const path = usePathname();
  return (
    <header className="no-print sticky top-0 z-30 border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:gap-4">
        <Logo compact href="/app/counts" />
        <nav className="flex min-w-0 flex-1 items-center overflow-x-auto sm:ml-4 sm:gap-0.5" aria-label="Account">
          {links.map((l) => {
            const active = path.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-2 py-2 text-sm whitespace-nowrap sm:px-2.5 ${active ? "font-medium text-gray-900" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        {path !== "/new" && (
          <Link href="/new" className={buttonClass("primary", "sm", "shrink-0")}>
            <span className="sm:hidden">New</span>
            <span className="hidden sm:inline">New count</span>
          </Link>
        )}
      </div>
    </header>
  );
};

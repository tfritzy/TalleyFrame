"use client";

import { authClient } from "@/lib/auth-client";
import { AppHeader } from "./app-header";
import { Logo } from "./logo";
import { HeaderNav } from "./header-nav";

export const SiteHeader = () => {
  const { data, isPending } = authClient.useSession();
  if (data?.user) return <AppHeader />;
  return (
    <header className="no-print sticky top-0 z-30 border-b border-gray-200 bg-white">
      <div className="relative mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <HeaderNav pending={isPending} />
      </div>
    </header>
  );
};

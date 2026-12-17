import { Logo } from "./logo";
import { HeaderNav } from "./header-nav";

export const SiteHeader = () => (
  <header className="no-print sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
    <div className="relative mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
      <Logo />
      <HeaderNav />
    </div>
  </header>
);

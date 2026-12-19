import Link from "next/link";

export const LogoMark = ({ className = "h-6 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect x="1" y="1" width="22" height="22" rx="5" fill="#16181d" />
    <path d="M4.5 14h15" stroke="#f5c400" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M12 19V6.5M8.4 10.1 12 6.5l3.6 3.6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Logo = ({ href = "/", compact = false }: { href?: string; compact?: boolean }) => (
  <Link href={href} className="flex shrink-0 items-center gap-2 font-semibold text-gray-900" aria-label={href === "/" ? "Tallyframe home" : "Your counts"}>
    <LogoMark />
    <span className={`text-[17px] tracking-tight ${compact ? "hidden sm:inline" : ""}`}>Tallyframe</span>
  </Link>
);

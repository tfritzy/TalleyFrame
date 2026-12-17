import Link from "next/link";

export const LogoMark = ({ className = "h-6 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect x="1" y="1" width="22" height="22" rx="5" fill="#1d5fd6" />
    <path d="M7 6.5v11M10.5 6.5v11M14 6.5v11M17.5 6.5v11" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M5.5 15.5 19 8.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const Logo = ({ href = "/" }: { href?: string }) => (
  <Link href={href} className="flex items-center gap-2 font-semibold text-gray-900" aria-label="Tallyframe home">
    <LogoMark />
    <span className="text-[17px] tracking-tight">Tallyframe</span>
  </Link>
);

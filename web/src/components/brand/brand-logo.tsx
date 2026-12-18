export const BrandMark = ({ className = "h-7 w-7" }: { className?: string }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <rect x="1.5" y="1.5" width="25" height="25" rx="6.5" fill="none" stroke="#1a1a17" strokeWidth="2.2" />
    <path d="M8.5 8v12M12.5 8v12M16.5 8v12M20.5 8v12" stroke="#1a1a17" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M5.5 18.5 23 9.5" stroke="#f2a900" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

export const BrandLogo = ({ size = "md" }: { size?: "md" | "lg" }) => (
  <span className="flex items-center gap-2">
    <BrandMark className={size === "lg" ? "h-12 w-12" : "h-7 w-7"} />
    <span className={`font-semibold tracking-tight text-gray-900 ${size === "lg" ? "text-4xl" : "text-[19px]"}`}>Tallyframe</span>
  </span>
);

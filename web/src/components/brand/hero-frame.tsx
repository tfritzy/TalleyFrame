export const HeroFrame = ({ className = "" }: { className?: string }) => (
  <figure className={className}>
    <div className="relative overflow-hidden rounded-xl bg-gray-900" style={{ aspectRatio: "16 / 9" }}>
      <img src="/hero-placeholder.jpg" alt="A city crosswalk with people walking across and a taxi waiting at the light" className="h-full w-full object-cover" />
      <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <line x1="1095" y1="560" x2="1095" y2="830" stroke="#1a1a17" strokeWidth="14" strokeLinecap="round" opacity="0.85" />
        <line x1="1095" y1="560" x2="1095" y2="830" stroke="#f2a900" strokeWidth="8" strokeLinecap="round" />
        <g>
          <path d="M1110 770 H1175" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
          <path d="M1110 770 H1170" stroke="#2459d6" strokeWidth="8" strokeLinecap="round" />
          <polygon points="1196,770 1168,751 1168,789" fill="#2459d6" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
          <rect x="1210" y="743" width="70" height="54" rx="8" fill="#fff" />
          <text x="1245" y="782" textAnchor="middle" fontSize="36" fontWeight="700" fill="#2459d6">14</text>
        </g>
        <g>
          <path d="M1080 770 H1015" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
          <path d="M1080 770 H1020" stroke="#c2255c" strokeWidth="8" strokeLinecap="round" />
          <polygon points="994,770 1022,751 1022,789" fill="#c2255c" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
          <rect x="910" y="743" width="70" height="54" rx="8" fill="#fff" />
          <text x="945" y="782" textAnchor="middle" fontSize="36" fontWeight="700" fill="#c2255c">9</text>
        </g>
        <rect x="1262" y="478" width="72" height="210" rx="6" fill="none" stroke="#f2a900" strokeWidth="5" />
      </svg>
      <div className="absolute left-3 top-3 rounded-lg bg-white/95 px-3 py-2 shadow-sm sm:left-4 sm:top-4">
        <p className="tabular text-2xl font-semibold leading-none text-gray-900 sm:text-3xl">23</p>
        <p className="mt-1 text-xs text-gray-600 sm:text-sm">people crossed</p>
      </div>
    </div>
  </figure>
);

import { BrandLogo, BrandMark } from "@/components/brand/brand-logo";

const COLORS = [
  { name: "Paper", hex: "#faf8f4", ring: true },
  { name: "Ink", hex: "#1a1a17" },
  { name: "Signal amber", hex: "#f2a900" },
  { name: "Arrow one way", hex: "#2459d6" },
  { name: "Arrow the other way", hex: "#c2255c" },
  { name: "Rule", hex: "#e6e1d8", ring: true },
];

export default function BrandPreview() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-14 px-4 py-12">
      <section className="flex flex-wrap items-center gap-10">
        <BrandLogo size="lg" />
        <div className="flex items-center gap-6">
          <BrandMark className="h-16 w-16" />
          <BrandMark className="h-8 w-8" />
          <BrandMark className="h-4 w-4" />
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-900">
            <svg viewBox="0 0 28 28" className="h-10 w-10" aria-hidden="true">
              <rect x="1.5" y="1.5" width="25" height="25" rx="6.5" fill="none" stroke="#faf8f4" strokeWidth="2.2" />
              <path d="M8.5 8v12M12.5 8v12M16.5 8v12M20.5 8v12" stroke="#faf8f4" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M5.5 18.5 23 9.5" stroke="#f2a900" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {COLORS.map((c) => (
          <div key={c.name}>
            <div className={`h-20 rounded-xl ${c.ring ? "border border-gray-300" : ""}`} style={{ background: c.hex }} />
            <p className="mt-2 text-sm font-medium">{c.name}</p>
            <p className="tabular text-xs text-gray-500">{c.hex}</p>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <p className="text-6xl font-semibold tracking-tight">Count what crosses the line.</p>
        <p className="text-2xl font-semibold tracking-tight">Cars each way, every 15 minutes</p>
        <p className="max-w-2xl text-lg leading-relaxed text-gray-700">
          Upload a video from any camera and draw a line. Tallyframe counts what crosses it, each way, and shows you every one so you can check.
        </p>
        <p className="tabular flex items-baseline gap-8 text-5xl font-semibold">
          <span>1,284</span>
          <span>0:14</span>
          <span>62 / 22</span>
        </p>
      </section>
    </main>
  );
}

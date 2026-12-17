import { ImageResponse } from "next/og";

export const alt = "Tallyframe: count cars, people and more in your videos";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BARS = [18, 26, 41, 63, 88, 100, 84, 61, 47, 52, 58, 49];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg viewBox="0 0 24 24" width="64" height="64">
            <rect x="1" y="1" width="22" height="22" rx="5" fill="#1d5fd6" />
            <path d="M7 6.5v11M10.5 6.5v11M14 6.5v11M17.5 6.5v11M5.5 15.5 19 8.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700, color: "#111827" }}>Tallyframe</div>
        </div>
        <div style={{ marginTop: 56, fontSize: 64, fontWeight: 700, color: "#111827", lineHeight: 1.15, maxWidth: 900 }}>
          Count cars, people and almost anything else in your videos.
        </div>
        <div style={{ marginTop: "auto", display: "flex", alignItems: "flex-end", gap: 14, height: 150 }}>
          {BARS.map((h, i) => (
            <div key={i} style={{ width: 64, height: `${h}%`, background: i === 5 ? "#1d5fd6" : "#c7d7f5", borderRadius: "8px 8px 0 0" }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}

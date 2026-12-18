import { ImageResponse } from "next/og";

export const alt = "Tallyframe: count the cars and people in your video";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f7f7f4", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg viewBox="0 0 24 24" width="64" height="64">
            <rect x="1" y="1" width="22" height="22" rx="5" fill="#16181d" />
            <path d="M4.5 14h15" stroke="#f5c400" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M12 19V6.5M8.4 10.1 12 6.5l3.6 3.6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700, color: "#16181d" }}>Tallyframe</div>
        </div>
        <div style={{ marginTop: 52, fontSize: 68, fontWeight: 700, color: "#16181d", lineHeight: 1.12, maxWidth: 900 }}>
          Count the cars and people in your video.
        </div>
        <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 28 }}>
          <div style={{ display: "flex", flex: 1, height: 10, borderRadius: 5, background: "#f5c400" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 44, fontWeight: 700, color: "#2563eb" }}>↓ 7</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 44, fontWeight: 700, color: "#ea580c" }}>↑ 11</div>
        </div>
      </div>
    ),
    size,
  );
}

import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#16181d" }}>
        <svg viewBox="0 0 24 24" width="180" height="180">
          <path d="M4.5 14h15" stroke="#f5c400" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M12 19V6.5M8.4 10.1 12 6.5l3.6 3.6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    size,
  );
}

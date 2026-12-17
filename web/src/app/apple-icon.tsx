import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#1d5fd6" }}>
        <svg viewBox="0 0 24 24" width="180" height="180">
          <path d="M7 6.5v11M10.5 6.5v11M14 6.5v11M17.5 6.5v11M5.5 15.5 19 8.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    ),
    size,
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = process.env.PUBLIC_URL || "https://tallyframe.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Tallyframe: count cars, people and more in your videos",
    template: "%s · Tallyframe",
  },
  description:
    "Upload a video, draw a line, and count the cars, people and bikes that cross it, by direction and time of day. Free accounts count 15 minutes of video a month.",
  applicationName: "Tallyframe",
  openGraph: {
    type: "website",
    siteName: "Tallyframe",
    url: "/",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-white text-gray-900">{children}</body>
    </html>
  );
}

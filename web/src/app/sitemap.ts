import type { MetadataRoute } from "next";
import { USE_CASES } from "@/lib/content/use-cases";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.PUBLIC_URL || "https://tallyframe.app";
  const paths = ["/", "/pricing", "/faq", "/benchmark", "/docs/api", "/sign-up", "/terms", "/privacy", ...USE_CASES.map((u) => `/uses/${u.slug}`)];
  return paths.map((p) => ({ url: `${base}${p}`, changeFrequency: "monthly", priority: p === "/" ? 1 : 0.6 }));
}

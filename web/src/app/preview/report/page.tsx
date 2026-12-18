import { ReportPreview } from "@/components/brand/report-preview";

export default async function ReportPreviewPage({ searchParams }: { searchParams: Promise<{ id?: string; share?: string }> }) {
  const { id, share } = await searchParams;
  return <ReportPreview id={id ?? null} share={share ?? null} />;
}

import type { Bucket, ReportModel } from "./report";
import type { Keyframe } from "./keyframes";
import { capitalize, formatTime } from "./format";

export interface PdfInput {
  title: string;
  subtitle: string;
  report: ReportModel;
  chartTitle: string;
  buckets: Bucket[];
  peaks: { bucket: Bucket; keyframe: Keyframe | null }[];
  settings: [string, string][];
}

const MARGIN = 48;
const ACCENT: [number, number, number] = [29, 78, 216];
const TEXT: [number, number, number] = [24, 24, 27];
const MUTED: [number, number, number] = [110, 110, 120];
const RULE: [number, number, number] = [227, 227, 231];

export const buildPdf = async (input: PdfInput): Promise<Blob> => {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - MARGIN * 2;
  let y = MARGIN;

  const ensure = (needed: number) => {
    if (y + needed > pageH - MARGIN) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const heading = (text: string) => {
    ensure(40);
    y += 10;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...TEXT);
    doc.text(text, MARGIN, y);
    y += 16;
  };

  const table = (headers: string[], rows: string[][], widths: number[], leftOnly = false) => {
    const rowH = 20;
    const drawRow = (cells: string[], bold: boolean) => {
      ensure(rowH);
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(10);
      doc.setTextColor(...(bold ? MUTED : TEXT));
      let x = MARGIN;
      cells.forEach((cell, i) => {
        const w = widths[i] ?? 100;
        const right = i > 0 && !leftOnly;
        const text = doc.splitTextToSize(cell, w - 8)[0] ?? "";
        doc.text(text, right ? x + w - 4 : x + 4, y + 13, { align: right ? "right" : "left" });
        x += w;
      });
      doc.setDrawColor(...RULE);
      doc.line(MARGIN, y + rowH, MARGIN + widths.reduce((a, b) => a + b, 0), y + rowH);
      y += rowH;
    };
    drawRow(headers, true);
    for (const r of rows) drawRow(r, false);
    y += 6;
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...TEXT);
  doc.text(doc.splitTextToSize(input.title, contentW)[0] ?? input.title, MARGIN, y + 8);
  y += 26;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(input.subtitle, MARGIN, y);
  y += 18;

  heading("Totals by type");
  if (input.report.byType.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("No objects were detected.", MARGIN, y + 4);
    y += 18;
  } else {
    table(
      ["Type", "Objects"],
      [...input.report.byType.map((t) => [capitalize(t.label), String(t.count)]), ["Total", String(input.report.objectsTotal)]],
      [contentW - 120, 120],
    );
  }

  if (input.report.regions.length > 0) {
    heading("Lines and zones");
    table(
      ["Name", "In / entered", "Out / left"],
      input.report.regions.map((r) => [`${r.name} (${r.kind})`, String(r.in), String(r.out)]),
      [contentW - 220, 110, 110],
    );
    for (const r of input.report.regions) {
      if (r.byLabel.length === 0) continue;
      ensure(40);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...TEXT);
      doc.text(`${r.name} by type`, MARGIN, y + 10);
      y += 16;
      table(
        ["Type", "In / entered", "Out / left"],
        r.byLabel.map((l) => [capitalize(l.label), String(l.in), String(l.out)]),
        [contentW - 220, 110, 110],
      );
    }
  }

  heading(input.chartTitle);
  const chartH = 150;
  ensure(chartH + 30);
  const max = Math.max(1, ...input.buckets.map((b) => b.total));
  const n = input.buckets.length;
  const gap = n > 40 ? 1 : 2;
  const barW = Math.max(1, (contentW - gap * (n - 1)) / n);
  doc.setDrawColor(...RULE);
  doc.line(MARGIN, y + chartH, MARGIN + contentW, y + chartH);
  doc.setFillColor(...ACCENT);
  input.buckets.forEach((b, i) => {
    const h = (b.total / max) * (chartH - 14);
    if (h > 0) doc.rect(MARGIN + i * (barW + gap), y + chartH - h, barW, h, "F");
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(String(max), MARGIN, y + 8);
  doc.text("0:00", MARGIN, y + chartH + 12);
  doc.text(formatTime(input.report.duration), MARGIN + contentW, y + chartH + 12, { align: "right" });
  y += chartH + 24;

  if (input.peaks.length > 0) {
    heading("Busiest moments");
    for (const { bucket, keyframe } of input.peaks) {
      const imgW = contentW;
      const imgH = keyframe ? (keyframe.height / keyframe.width) * imgW : 0;
      ensure(24 + Math.min(imgH, 320));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...TEXT);
      doc.text(`${formatTime(bucket.start)} to ${formatTime(bucket.end)}: ${bucket.total} events`, MARGIN, y + 10);
      y += 18;
      if (keyframe) {
        const h = Math.min(imgH, 320);
        const w = (keyframe.width / keyframe.height) * h;
        doc.addImage(keyframe.dataUrl, "JPEG", MARGIN, y, w, h);
        y += h + 12;
      }
    }
  }

  heading("Settings");
  table(
    ["Setting", "Value"],
    input.settings.map(([k, v]) => [k, v]),
    [180, contentW - 180],
    true,
  );

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Tallyframe report · page ${i} of ${pages}`, MARGIN, pageH - 24);
  }
  return doc.output("blob");
};

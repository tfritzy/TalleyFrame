import { computeCounts, eventsCsv, intervalCsv, parseRegions, pickBinSeconds } from "@/lib/core/counting";
import { forbidden, handle, notFound } from "./errors";
import { ownerOf, requireActor } from "./actor";
import { getJob, getShared, loadTracks, removedOf, type JobRow } from "./jobs";
import { track } from "./analytics";

const validZone = (tz: string | null): string | undefined => {
  if (!tz) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return undefined;
  }
};

const fileName = (row: JobRow, kind: string): string =>
  `${row.name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "count"}-${kind}.csv`;

export const exportCsv = (kind: "events" | "intervals") =>
  handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const search = new URL(request.url).searchParams;
    const shareToken = search.get("share");
    let row: JobRow | null;
    if (shareToken) {
      row = await getShared(shareToken);
      if (!row || row.id !== id) throw notFound();
    } else {
      const actor = await requireActor();
      row = await getJob(actor, id);
      if (actor.kind === "user" && !actor.emailVerified) throw forbidden("Confirm your email address to download results.");
      await track("export_csv", ownerOf(actor), { kind });
    }
    if (row.status !== "done") throw notFound("These results aren't ready yet.");
    const tracks = await loadTracks(row);
    if (!tracks) throw notFound("These results are no longer available.");
    const regions = parseRegions(row.regions);
    const results = computeCounts(tracks, regions, removedOf(row));
    const options = { start: row.recordedAt ? new Date(row.recordedAt.getTime() + (row.trimStart ?? 0) * 1000) : null, timeZone: validZone(search.get("tz")) ?? validZone(row.timeZone) };
    const duration = row.durationSeconds ?? tracks.duration;
    const requestedBin = Number(search.get("bin"));
    const bin = [60, 300, 900, 1800, 3600].includes(requestedBin) ? requestedBin : pickBinSeconds(duration);
    const csv = kind === "events" ? eventsCsv(results, regions, options) : intervalCsv(results, regions, duration, bin, options);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName(row, kind)}"`,
        "Cache-Control": "no-store",
      },
    });
  });

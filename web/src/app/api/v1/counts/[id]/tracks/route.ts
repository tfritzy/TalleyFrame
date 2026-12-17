import { gunzipSync } from "node:zlib";
import { handle, forbidden, notFound } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { getJob, getShared } from "@/lib/server/jobs";
import { storage } from "@/lib/server/storage";

export const GET = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const shareToken = new URL(request.url).searchParams.get("share");
  let row;
  if (shareToken) {
    row = await getShared(shareToken);
    if (!row || row.id !== id) throw notFound();
  } else {
    const actor = await requireActor();
    row = await getJob(actor, id);
    if (actor.kind === "user" && !actor.emailVerified) throw forbidden("Confirm your email address to see these results.");
  }
  if (row.status !== "done" || !row.tracksKey) throw notFound("These results aren't ready yet.");
  const body = await storage().getObject(row.tracksKey);
  if (!body) throw notFound("These results are no longer available.");
  return new Response(new Uint8Array(body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, max-age=3600",
    },
  });
});

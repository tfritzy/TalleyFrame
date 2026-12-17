import { NextResponse } from "next/server";
import { handle, readJson } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { completeUpload, videoJson } from "@/lib/server/videos";

export const maxDuration = 120;

export const POST = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const video = await completeUpload(await requireActor(), id, await readJson(request));
  return NextResponse.json({ video: await videoJson(video) });
});

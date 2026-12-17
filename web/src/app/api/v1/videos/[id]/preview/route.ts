import { NextResponse } from "next/server";
import { handle, readJson } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { previewVideo } from "@/lib/server/videos";

export const maxDuration = 180;

export const POST = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return NextResponse.json(await previewVideo(await requireActor(), id, await readJson(request)));
});

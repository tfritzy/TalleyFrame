import { NextResponse } from "next/server";
import { handle } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { getVideo, videoJson } from "@/lib/server/videos";

export const GET = handle(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return NextResponse.json({ video: await videoJson(await getVideo(await requireActor(), id)) });
});

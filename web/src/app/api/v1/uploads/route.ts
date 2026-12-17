import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { handle, readJson } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { clientIp } from "@/lib/server/rate-limit";
import { createUpload, videoJson } from "@/lib/server/videos";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor(true);
  const result = await createUpload(actor, await readJson(request), clientIp(await headers()));
  return NextResponse.json(
    { video: await videoJson(result.video), partSize: result.partSize, partCount: result.partCount },
    { status: 201 },
  );
});

import { NextResponse } from "next/server";
import { handle } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { abortUpload } from "@/lib/server/videos";

export const DELETE = handle(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await abortUpload(await requireActor(), id);
  return NextResponse.json({ ok: true });
});

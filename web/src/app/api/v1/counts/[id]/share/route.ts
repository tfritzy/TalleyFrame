import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/server/errors";
import { requireUser } from "@/lib/server/actor";
import { countJson, setShare } from "@/lib/server/jobs";

export const POST = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { enabled } = z.object({ enabled: z.boolean() }).parse(await readJson(request));
  const row = await setShare(await requireUser(), id, enabled);
  return NextResponse.json({ count: await countJson(row, { urls: true }) });
});

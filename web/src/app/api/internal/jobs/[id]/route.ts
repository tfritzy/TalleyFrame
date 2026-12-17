import { NextResponse } from "next/server";
import { handle, readJson } from "@/lib/server/errors";
import { handleWorkerEvent } from "@/lib/server/jobs";

export const POST = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await handleWorkerEvent(id, request.headers.get("x-job-token"), await readJson(request));
  return NextResponse.json({ ok: true });
});

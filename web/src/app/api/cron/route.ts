import { NextResponse } from "next/server";
import { handle, forbidden } from "@/lib/server/errors";
import { verifyHmac } from "@/lib/server/sign";
import { cleanup, recoverStale } from "@/lib/server/jobs";

export const POST = handle(async (request: Request) => {
  if (!verifyHmac("cron", "run", request.headers.get("x-cron-token"))) throw forbidden();
  await recoverStale(true);
  await cleanup(true);
  return NextResponse.json({ ok: true });
});

import { NextResponse } from "next/server";
import { badRequest, handle } from "@/lib/server/errors";
import { requireUser } from "@/lib/server/actor";
import { countJson, startCount } from "@/lib/server/jobs";

export const POST = handle(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const text = await request.text();
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      throw badRequest("The request body must be JSON.");
    }
  }
  const result = await startCount(await requireUser(), id, body);
  return NextResponse.json({ count: await countJson(result.job), checkoutUrl: result.checkoutUrl ?? null });
});

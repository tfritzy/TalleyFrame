import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/server/errors";
import { requireUser } from "@/lib/server/actor";
import { confirmCheckout } from "@/lib/server/billing";
import { onVideoPaid } from "@/lib/server/jobs";

const input = z.object({ sessionId: z.string().min(1).max(200) });

export const POST = handle(async (request: Request) => {
  const actor = await requireUser();
  const { sessionId } = input.parse(await readJson(request));
  await confirmCheckout(actor, sessionId, onVideoPaid);
  return NextResponse.json({ ok: true });
});

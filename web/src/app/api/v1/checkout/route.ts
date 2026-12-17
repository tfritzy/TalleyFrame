import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/server/errors";
import { ownerOf, requireUser } from "@/lib/server/actor";
import { minutesCheckout, subscriptionCheckout } from "@/lib/server/billing";
import { track } from "@/lib/server/analytics";

const input = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("subscription"), plan: z.enum(["starter", "pro"]), interval: z.enum(["month", "year"]).default("month") }),
  z.object({ kind: z.literal("minutes"), pack: z.string().max(20) }),
]);

export const POST = handle(async (request: Request) => {
  const actor = await requireUser();
  const body = input.parse(await readJson(request));
  const url =
    body.kind === "subscription" ? await subscriptionCheckout(actor, body.plan, body.interval) : await minutesCheckout(actor, body.pack);
  await track("checkout_started", ownerOf(actor), { kind: body.kind });
  return NextResponse.json({ url });
});

import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { handleStripeEvent, stripe } from "@/lib/server/billing";
import { onVideoPaid } from "@/lib/server/jobs";

export const POST = async (request: Request) => {
  const signature = request.headers.get("stripe-signature");
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  const payload = await request.text();
  let event;
  try {
    event = stripe().webhooks.constructEvent(payload, signature, secret);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  try {
    await handleStripeEvent(event, onVideoPaid);
  } catch (error) {
    console.error("stripe webhook failed", event.type, error);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
};

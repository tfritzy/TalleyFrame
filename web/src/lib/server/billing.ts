import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { customer, stripeEvent, user } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { badRequest, conflict } from "./errors";
import { ensureCustomer } from "./usage";
import type { UserActor } from "./actor";

let client: Stripe | null = null;

export const stripe = (): Stripe => {
  if (!client) {
    const key = env().STRIPE_SECRET_KEY;
    if (!key) throw conflict("Payments aren't set up yet.");
    client = new Stripe(key, { appInfo: { name: "Tallyframe" } });
  }
  return client;
};

const url = (path: string): string => `${env().PUBLIC_URL}${path}`;

export const ensureStripeCustomer = async (actor: UserActor): Promise<string> => {
  const row = await ensureCustomer(actor.userId);
  if (row.stripeCustomerId) {
    const existing = await stripe()
      .customers.retrieve(row.stripeCustomerId)
      .catch((error: unknown) => {
        if (error instanceof Stripe.errors.StripeInvalidRequestError && error.code === "resource_missing") return null;
        throw error;
      });
    if (existing && !existing.deleted) return existing.id;
  }
  const created = await stripe().customers.create(
    { email: actor.email, name: actor.name || undefined, metadata: { userId: actor.userId } },
    { idempotencyKey: `customer-${actor.userId}-${row.stripeCustomerId ?? "new"}` },
  );
  await db
    .update(customer)
    .set({ stripeCustomerId: created.id, updatedAt: new Date() })
    .where(eq(customer.userId, actor.userId));
  return created.id;
};

export const videoCheckout = async (
  actor: UserActor,
  jobId: string,
  name: string,
  description: string,
  amountCents: number,
): Promise<{ id: string; url: string }> => {
  const session = await stripe().checkout.sessions.create(
    {
      mode: "payment",
      customer: await ensureStripeCustomer(actor),
      client_reference_id: actor.userId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: amountCents,
            product_data: { name: `Count: ${name}`.slice(0, 120), description: description },
          },
        },
      ],
      invoice_creation: { enabled: true },
      allow_promotion_codes: true,
      payment_intent_data: { metadata: { jobId, userId: actor.userId } },
      metadata: { kind: "video", userId: actor.userId, jobId },
      success_url: url(`/app/counts/${jobId}?paid=1&session_id={CHECKOUT_SESSION_ID}`),
      cancel_url: url(`/app/counts/${jobId}`),
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    },
    { idempotencyKey: `video-${jobId}-${amountCents}-${Math.floor(Date.now() / 3_000_000)}` },
  );
  if (!session.url) throw new Error("Stripe did not return a checkout link");
  return { id: session.id, url: session.url };
};

let portalConfig: string | null = null;

const portalConfiguration = async (): Promise<string> => {
  if (portalConfig) return portalConfig;
  const s = stripe();
  const existing = await s.billingPortal.configurations.list({ active: true, limit: 20 });
  const ours = existing.data.find((c) => c.metadata?.tallyframe === "2");
  if (ours) return (portalConfig = ours.id);
  const created = await s.billingPortal.configurations.create({
    business_profile: { headline: "Your Tallyframe receipts and payment details" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
    },
    metadata: { tallyframe: "2" },
  });
  return (portalConfig = created.id);
};

export const portalUrl = async (actor: UserActor): Promise<string> => {
  const session = await stripe().billingPortal.sessions.create({
    customer: await ensureStripeCustomer(actor),
    configuration: await portalConfiguration(),
    return_url: url("/app/billing"),
  });
  return session.url;
};

export const refundPayment = async (paymentIntentId: string): Promise<void> => {
  await stripe().refunds.create({ payment_intent: paymentIntentId }, { idempotencyKey: `refund-${paymentIntentId}` });
};

export type PaidVideoHandler = (jobId: string, paymentIntentId: string | null, sessionId: string) => Promise<void>;

const applyCheckoutSession = async (session: Stripe.Checkout.Session, onVideoPaid: PaidVideoHandler): Promise<void> => {
  if (session.status !== "complete") return;
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return;
  if (session.metadata?.kind === "video" && session.metadata?.jobId) {
    const pi = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
    await onVideoPaid(session.metadata.jobId, pi, session.id);
  }
};

export const confirmCheckout = async (actor: UserActor, sessionId: string, onVideoPaid: PaidVideoHandler): Promise<void> => {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw badRequest("That checkout link isn't valid.");
  const session = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!session || session.metadata?.userId !== actor.userId) throw badRequest("We couldn't find that checkout.");
  await applyCheckoutSession(session, onVideoPaid);
};

export const handleStripeEvent = async (event: Stripe.Event, onVideoPaid: PaidVideoHandler): Promise<void> => {
  const inserted = await db.insert(stripeEvent).values({ id: event.id, type: event.type }).onConflictDoNothing().returning();
  if (inserted.length === 0) return;
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        await applyCheckoutSession(event.data.object, onVideoPaid);
        break;
      }
      default:
        break;
    }
  } catch (error) {
    await db.delete(stripeEvent).where(eq(stripeEvent.id, event.id));
    throw error;
  }
};

export const deleteStripeCustomer = async (userId: string): Promise<void> => {
  const [row] = await db.select().from(customer).where(eq(customer.userId, userId)).limit(1);
  if (!row?.stripeCustomerId || !env().STRIPE_SECRET_KEY) return;
  await stripe().customers.del(row.stripeCustomerId).catch(() => undefined);
};

export const userEmail = async (userId: string): Promise<{ email: string; name: string } | null> => {
  const [row] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
  return row ?? null;
};


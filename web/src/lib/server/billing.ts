import Stripe from "stripe";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { customer, stripeEvent, user } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { MINUTE_PACKS, PLANS, isPlanId, type BillingInterval, type PlanId } from "@/lib/core/plans";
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
  if (row.stripeCustomerId) return row.stripeCustomerId;
  const created = await stripe().customers.create(
    { email: actor.email, name: actor.name || undefined, metadata: { userId: actor.userId } },
    { idempotencyKey: `customer-${actor.userId}` },
  );
  await db
    .update(customer)
    .set({ stripeCustomerId: created.id, updatedAt: new Date() })
    .where(eq(customer.userId, actor.userId));
  return created.id;
};

const priceCache = new Map<string, string>();

const productFor = async (plan: PlanId): Promise<string> => {
  const s = stripe();
  const found = await s.products.search({ query: `metadata['tallyframe_plan']:'${plan}' AND active:'true'` });
  if (found.data[0]) return found.data[0].id;
  const created = await s.products.create({
    name: `Tallyframe ${PLANS[plan].name}`,
    metadata: { tallyframe_plan: plan },
  });
  return created.id;
};

export const priceFor = async (plan: PlanId, interval: BillingInterval): Promise<string> => {
  const lookupKey = `tallyframe_${plan}_${interval}`;
  const cached = priceCache.get(lookupKey);
  if (cached) return cached;
  const s = stripe();
  const existing = await s.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  let id = existing.data[0]?.id;
  if (!id) {
    const created = await s.prices.create({
      product: await productFor(plan),
      currency: "usd",
      unit_amount: interval === "year" ? PLANS[plan].yearlyPriceCents : PLANS[plan].priceCents,
      recurring: { interval },
      lookup_key: lookupKey,
      metadata: { tallyframe_plan: plan, interval },
    });
    id = created.id;
  }
  priceCache.set(lookupKey, id);
  return id;
};

export const subscriptionCheckout = async (actor: UserActor, plan: string, interval: BillingInterval): Promise<string> => {
  if (!isPlanId(plan) || plan === "free") throw badRequest("Choose Starter or Pro.");
  const row = await ensureCustomer(actor.userId);
  if (row.stripeSubscriptionId && row.subscriptionStatus && row.subscriptionStatus !== "canceled") {
    return portalUrl(actor);
  }
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer: await ensureStripeCustomer(actor),
    client_reference_id: actor.userId,
    line_items: [{ price: await priceFor(plan, interval), quantity: 1 }],
    allow_promotion_codes: true,
    subscription_data: { metadata: { userId: actor.userId, plan, interval } },
    metadata: { kind: "subscription", userId: actor.userId, plan, interval },
    success_url: url("/app/billing?status=subscribed&session_id={CHECKOUT_SESSION_ID}"),
    cancel_url: url("/app/billing"),
  });
  if (!session.url) throw new Error("Stripe did not return a checkout link");
  return session.url;
};

export const minutesCheckout = async (actor: UserActor, packId: string): Promise<string> => {
  const pack = MINUTE_PACKS.find((p) => p.id === packId);
  if (!pack) throw badRequest("Choose a minute pack.");
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer: await ensureStripeCustomer(actor),
    client_reference_id: actor.userId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pack.priceCents,
          product_data: { name: `${pack.minutes.toLocaleString("en-US")} extra minutes`, description: "Never expire. Used after your monthly minutes." },
        },
      },
    ],
    invoice_creation: { enabled: true },
    metadata: { kind: "minutes", userId: actor.userId, minutes: String(pack.minutes) },
    success_url: url("/app/billing?status=minutes&session_id={CHECKOUT_SESSION_ID}"),
    cancel_url: url("/app/billing"),
  });
  if (!session.url) throw new Error("Stripe did not return a checkout link");
  return session.url;
};

export const videoCheckout = async (
  actor: UserActor,
  jobId: string,
  name: string,
  minutes: number,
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
            product_data: { name: `Count: ${name}`.slice(0, 120), description: `${minutes} minutes of video` },
          },
        },
      ],
      invoice_creation: { enabled: true },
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
  const ours = existing.data.find((c) => c.metadata?.tallyframe === "1");
  if (ours) return (portalConfig = ours.id);
  const products = await Promise.all(
    (["starter", "pro"] as const).map(async (plan) => ({
      product: await productFor(plan),
      prices: [await priceFor(plan, "month"), await priceFor(plan, "year")],
    })),
  );
  const created = await s.billingPortal.configurations.create({
    business_profile: { headline: "Manage your Tallyframe plan" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products,
      },
    },
    metadata: { tallyframe: "1" },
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

const syncSubscription = async (sub: Stripe.Subscription): Promise<void> => {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let userId = sub.metadata?.userId;
  if (!userId) {
    const [row] = await db.select().from(customer).where(eq(customer.stripeCustomerId, customerId)).limit(1);
    userId = row?.userId;
  }
  if (!userId) return;
  const item = sub.items.data[0];
  const planMeta = item?.price.metadata?.tallyframe_plan ?? sub.metadata?.plan;
  const plan = planMeta && isPlanId(planMeta) ? planMeta : "free";
  const ended = sub.status === "canceled" || sub.status === "incomplete_expired" || sub.status === "unpaid";
  await ensureCustomer(userId);
  await db
    .update(customer)
    .set({
      plan: ended ? "free" : plan,
      stripeCustomerId: customerId,
      stripeSubscriptionId: ended ? null : sub.id,
      subscriptionStatus: sub.status,
      periodStart: item ? new Date(item.current_period_start * 1000) : null,
      periodEnd: item ? new Date(item.current_period_end * 1000) : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      billingInterval: item?.price.recurring?.interval === "year" ? "year" : "month",
      updatedAt: new Date(),
    })
    .where(eq(customer.userId, userId));
};

export type PaidVideoHandler = (jobId: string, paymentIntentId: string | null, sessionId: string) => Promise<void>;

const applyCheckoutSession = async (session: Stripe.Checkout.Session, onVideoPaid: PaidVideoHandler): Promise<void> => {
  if (session.status !== "complete") return;
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return;
  const kind = session.metadata?.kind;
  if (kind === "minutes") {
    const userId = session.metadata?.userId;
    const minutes = Number(session.metadata?.minutes ?? 0);
    if (!userId || minutes <= 0) return;
    const marker = await db.insert(stripeEvent).values({ id: `session:${session.id}`, type: "minutes.credited" }).onConflictDoNothing().returning();
    if (marker.length === 0) return;
    try {
      await ensureCustomer(userId);
      await db
        .update(customer)
        .set({ extraTenths: sql`${customer.extraTenths} + ${minutes * 10}`, updatedAt: new Date() })
        .where(eq(customer.userId, userId));
    } catch (error) {
      await db.delete(stripeEvent).where(eq(stripeEvent.id, `session:${session.id}`));
      throw error;
    }
  } else if (kind === "video" && session.metadata?.jobId) {
    const pi = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
    await onVideoPaid(session.metadata.jobId, pi, session.id);
  } else if (kind === "subscription" && session.subscription) {
    const id = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
    await syncSubscription(await stripe().subscriptions.retrieve(id));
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
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSubscription(event.data.object);
        break;
      case "invoice.paid": {
        const invoice = event.data.object;
        const subId = invoice.parent?.subscription_details?.subscription;
        if (subId) await syncSubscription(await stripe().subscriptions.retrieve(typeof subId === "string" ? subId : subId.id));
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


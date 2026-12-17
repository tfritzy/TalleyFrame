import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { APIError } from "better-auth/api";
import { db } from "@/lib/db";
import { user } from "@/lib/db/schema";
import { isDeployed } from "@/lib/env";
import { signValue, unsignValue } from "./sign";
import { tooMany, unauthorized } from "./errors";

export interface UserActor {
  kind: "user";
  userId: string;
  email: string;
  name: string;
  emailVerified: boolean;
  via: "session" | "api_key";
}

export interface GuestActor {
  kind: "guest";
  guestId: string;
}

export type Actor = UserActor | GuestActor;

export const GUEST_COOKIE = "tf_guest";

export interface Owner {
  userId: string | null;
  guestId: string | null;
}

export const ownerOf = (actor: Actor): Owner =>
  actor.kind === "user" ? { userId: actor.userId, guestId: null } : { userId: null, guestId: actor.guestId };

const fromApiKey = async (key: string): Promise<UserActor> => {
  let result: Awaited<ReturnType<typeof auth.api.verifyApiKey>>;
  try {
    result = await auth.api.verifyApiKey({ body: { key } });
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 429) throw tooMany("Too many requests with this API key. Wait a minute and try again.");
    throw error;
  }
  if (result.error?.code === "RATE_LIMITED") throw tooMany("Too many requests with this API key. Wait a minute and try again.");
  if (!result.valid || !result.key) throw unauthorized("That API key isn't valid.");
  const [row] = await db.select().from(user).where(eq(user.id, result.key.referenceId)).limit(1);
  if (!row) throw unauthorized("That API key isn't valid.");
  return { kind: "user", userId: row.id, email: row.email, name: row.name, emailVerified: row.emailVerified, via: "api_key" };
};

export const currentUser = async (): Promise<UserActor | null> => {
  const h = await headers();
  const authorization = h.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) return fromApiKey(authorization.slice(7).trim());
  const session = await auth.api.getSession({ headers: h });
  if (!session) return null;
  return {
    kind: "user",
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    emailVerified: session.user.emailVerified,
    via: "session",
  };
};

export const requireUser = async (): Promise<UserActor> => {
  const actor = await currentUser();
  if (!actor) throw unauthorized();
  return actor;
};

export const readGuestId = async (): Promise<string | null> => {
  const jar = await cookies();
  return unsignValue("guest", jar.get(GUEST_COOKIE)?.value);
};

export const currentActor = async (createGuest = false): Promise<Actor | null> => {
  const signedIn = await currentUser();
  if (signedIn) return signedIn;
  const existing = await readGuestId();
  if (existing) return { kind: "guest", guestId: existing };
  if (!createGuest) return null;
  const guestId = crypto.randomUUID();
  const jar = await cookies();
  jar.set(GUEST_COOKIE, signValue("guest", guestId), {
    httpOnly: true,
    sameSite: "lax",
    secure: isDeployed(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return { kind: "guest", guestId };
};

export const requireActor = async (createGuest = false): Promise<Actor> => {
  const actor = await currentActor(createGuest);
  if (!actor) throw unauthorized();
  return actor;
};

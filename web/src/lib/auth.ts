import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { apiKey } from "@better-auth/api-key";
import { emailOTP } from "better-auth/plugins";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { env } from "@/lib/env";
import { sendPasswordResetEmail, sendSignInCodeEmail, sendVerificationEmail } from "@/lib/email";

const socialProviders = () => {
  const e = env();
  const providers: Record<string, { clientId: string; clientSecret: string; tenantId?: string }> = {};
  if (e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET) {
    providers.google = { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET };
  }
  if (e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET) {
    providers.github = { clientId: e.GITHUB_CLIENT_ID, clientSecret: e.GITHUB_CLIENT_SECRET };
  }
  if (e.MICROSOFT_CLIENT_ID && e.MICROSOFT_CLIENT_SECRET) {
    providers.microsoft = { clientId: e.MICROSOFT_CLIENT_ID, clientSecret: e.MICROSOFT_CLIENT_SECRET, tenantId: "common" };
  }
  return providers;
};

export const enabledSocialProviders = (): string[] => Object.keys(socialProviders());

export const auth = betterAuth({
  appName: "Tallyframe",
  baseURL: env().PUBLIC_URL,
  trustedOrigins: env().EXTRA_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean),
  secret: env().SECRET_KEY,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  advanced: {
    database: { generateId: "uuid" },
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-real-ip"] },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail(user.email, url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail(user.email, url);
    },
  },
  socialProviders: socialProviders(),
  databaseHooks: {
    user: {
      create: {
        after: async (created) => {
          const { track } = await import("@/lib/server/analytics");
          await track("signed_up", { userId: created.id });
        },
      },
    },
  },
  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        const { deleteUserData } = await import("@/lib/server/jobs");
        const { deleteStripeCustomer } = await import("@/lib/server/billing");
        await deleteStripeCustomer(user.id);
        await deleteUserData(user.id);
      },
    },
  },
  account: {
    accountLinking: { enabled: true, trustedProviders: ["google", "github", "microsoft"] },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 3600, max: 10 },
      "/request-password-reset": { window: 3600, max: 5 },
      "/send-verification-email": { window: 3600, max: 5 },
    },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      storeOTP: "hashed",
      rateLimit: { window: 600, max: 5 },
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type === "sign-in") await sendSignInCodeEmail(email, otp);
      },
    }),
    apiKey({
      defaultPrefix: "tf_",
      requireName: true,
      enableMetadata: false,
      rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
    }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;

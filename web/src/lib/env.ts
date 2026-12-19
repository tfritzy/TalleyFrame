import { z } from "zod";

const schema = z.object({
  APP_ENV: z.enum(["development", "test", "qa", "production"]).default("development"),
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  EXTRA_ORIGINS: z.string().default(""),
  DATABASE_URL: z.string().default("postgresql://postgres:postgres@localhost:5432/tallyframe"),
  SECRET_KEY: z.string().default("development-only-secret-change-me-0123456789"),
  STORAGE: z.enum(["r2", "local"]).optional(),
  LOCAL_STORAGE_DIR: z.string().default("./.data/storage"),
  R2_ACCOUNT_ID: z.string().default(""),
  R2_ACCESS_KEY_ID: z.string().default(""),
  R2_SECRET_ACCESS_KEY: z.string().default(""),
  R2_BUCKET: z.string().default(""),
  WORKER: z.enum(["modal", "local", "none"]).optional(),
  MODAL_APP: z.string().default("tallyframe"),
  MODAL_TOKEN_ID: z.string().default(""),
  MODAL_TOKEN_SECRET: z.string().default(""),
  WORKER_PYTHON: z.string().default("python3"),
  API_ORIGIN: z.string().default(""),
  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().default("Tallyframe <hello@tallyframe.app>"),
  CONTACT_EMAIL: z.string().default("support@tallyframe.app"),
  STRIPE_SECRET_KEY: z.string().default(""),
  STRIPE_WEBHOOK_SECRET: z.string().default(""),
  STRIPE_PRICE_STARTER: z.string().default(""),
  STRIPE_PRICE_PRO: z.string().default(""),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  GITHUB_CLIENT_ID: z.string().default(""),
  GITHUB_CLIENT_SECRET: z.string().default(""),
  MICROSOFT_CLIENT_ID: z.string().default(""),
  MICROSOFT_CLIENT_SECRET: z.string().default(""),
  ACCESS_TEAM_DOMAIN: z.string().default(""),
  ACCESS_AUD: z.string().default(""),
  COMP_PLANS: z.string().default(""),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export const env = (): Env => {
  if (!cached) {
    const raw: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(process.env)) {
      raw[key] = value === "" ? undefined : value;
    }
    cached = schema.parse(raw);
  }
  return cached;
};

export const isDeployed = (): boolean => env().APP_ENV === "qa" || env().APP_ENV === "production";

export const storageBackend = (): "r2" | "local" => env().STORAGE ?? (env().R2_BUCKET ? "r2" : "local");

export const workerBackend = (): "modal" | "local" | "none" => env().WORKER ?? (env().MODAL_TOKEN_ID ? "modal" : "local");

export const stripeEnabled = (): boolean => Boolean(env().STRIPE_SECRET_KEY);

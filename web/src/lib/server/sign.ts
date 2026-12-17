import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export const hmac = (purpose: string, value: string): string =>
  createHmac("sha256", env().SECRET_KEY).update(`${purpose}:${value}`).digest("base64url");

export const verifyHmac = (purpose: string, value: string, signature: string | null | undefined): boolean => {
  if (!signature) return false;
  const expected = Buffer.from(hmac(purpose, value));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
};

export const signValue = (purpose: string, value: string): string => `${value}.${hmac(purpose, value)}`;

export const unsignValue = (purpose: string, signed: string | null | undefined): string | null => {
  if (!signed) return null;
  const dot = signed.lastIndexOf(".");
  if (dot <= 0) return null;
  const value = signed.slice(0, dot);
  return verifyHmac(purpose, value, signed.slice(dot + 1)) ? value : null;
};

export const jobToken = (jobId: string): string => hmac("job", jobId);

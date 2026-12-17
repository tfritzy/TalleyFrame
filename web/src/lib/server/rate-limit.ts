import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { tooMany } from "./errors";

export const hit = async (key: string, windowSeconds: number): Promise<number> => {
  const now = Date.now();
  const bucket = Math.floor(now / (windowSeconds * 1000));
  const id = `app:${key}:${bucket}`;
  const rows = await db.execute<{ count: number }>(sql`
    insert into rate_limit (key, count, last_request) values (${id}, 1, ${now})
    on conflict (key) do update set count = rate_limit.count + 1, last_request = ${now}
    returning count
  `);
  return Number(rows.rows[0]?.count ?? 1);
};

export const limit = async (key: string, max: number, windowSeconds: number, message?: string): Promise<void> => {
  const count = await hit(key, windowSeconds);
  if (count > max) throw tooMany(message);
};

export const clientIp = (h: Headers): string =>
  h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";

export const pruneRateLimits = async (): Promise<void> => {
  await db.execute(sql`delete from rate_limit where key like 'app:%' and last_request < ${Date.now() - 2 * 86_400_000}`);
};

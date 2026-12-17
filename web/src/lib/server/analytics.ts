import { db } from "@/lib/db";
import { appEvent } from "@/lib/db/schema";
import type { Owner } from "./actor";

export type EventName =
  | "upload_started"
  | "upload_finished"
  | "preview_run"
  | "signed_up"
  | "count_started"
  | "count_finished"
  | "count_failed"
  | "results_viewed"
  | "checkout_started"
  | "subscribed"
  | "minutes_bought"
  | "video_paid"
  | "export_csv"
  | "share_created";

export const track = async (name: EventName, owner: Partial<Owner>, props?: Record<string, string | number | boolean>) => {
  try {
    await db.insert(appEvent).values({ name, userId: owner.userId ?? null, guestId: owner.guestId ?? null, props: props ?? null });
  } catch (error) {
    console.error("analytics", error);
  }
};

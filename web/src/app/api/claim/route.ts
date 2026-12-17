import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { handle } from "@/lib/server/errors";
import { GUEST_COOKIE, readGuestId, requireUser } from "@/lib/server/actor";
import { claimGuest } from "@/lib/server/jobs";

export const POST = handle(async () => {
  const actor = await requireUser();
  const guestId = await readGuestId();
  let draftId: string | null = null;
  if (guestId) {
    draftId = await claimGuest(guestId, actor.userId);
    (await cookies()).delete(GUEST_COOKIE);
  }
  return NextResponse.json({ draftId });
});

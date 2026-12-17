import { NextResponse } from "next/server";
import { handle } from "@/lib/server/errors";
import { requireUser } from "@/lib/server/actor";
import { portalUrl } from "@/lib/server/billing";

export const POST = handle(async () => NextResponse.json({ url: await portalUrl(await requireUser()) }));

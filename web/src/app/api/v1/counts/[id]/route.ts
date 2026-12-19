import { NextResponse } from "next/server";
import { handle, readJson } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { countJson, deleteCount, getJob, patchCount, recoverStale, refreshSummary } from "@/lib/server/jobs";
import { track } from "@/lib/server/analytics";
import { ownerOf } from "@/lib/server/actor";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  const actor = await requireActor();
  await recoverStale();
  const row = await refreshSummary(await getJob(actor, id));
  const locked = actor.kind === "user" && !actor.emailVerified && row.status === "done";
  if (row.status === "done" && new URL(request.url).searchParams.get("view") === "1") {
    await track("results_viewed", ownerOf(actor), { locked });
  }
  return NextResponse.json({ count: await countJson(row, { urls: true, locked }) });
});

export const PATCH = handle(async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  const actor = await requireActor();
  const row = await patchCount(actor, id, await readJson(request));
  const locked = actor.kind === "user" && !actor.emailVerified && row.status === "done";
  return NextResponse.json({ count: await countJson(row, { urls: true, locked }) });
});

export const DELETE = handle(async (_request: Request, { params }: Ctx) => {
  const { id } = await params;
  await deleteCount(await requireActor(), id);
  return NextResponse.json({ ok: true });
});

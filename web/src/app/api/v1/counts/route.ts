import { NextResponse } from "next/server";
import { handle, readJson } from "@/lib/server/errors";
import { requireActor } from "@/lib/server/actor";
import { countJson, createCount, listCounts, startCount } from "@/lib/server/jobs";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const cursor = new URL(request.url).searchParams.get("cursor");
  const { rows, nextCursor } = await listCounts(actor, cursor);
  return NextResponse.json({ counts: await Promise.all(rows.map((r) => countJson(r))), nextCursor });
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor(true);
  const body = await readJson(request);
  const created = await createCount(actor, body);
  const start = typeof body === "object" && body !== null && "start" in body && body.start === true;
  if (start && actor.kind === "user") {
    const started = await startCount(actor, created.id, { billing: "plan" });
    return NextResponse.json({ count: await countJson(started.job) }, { status: 201 });
  }
  return NextResponse.json({ count: await countJson(created) }, { status: 201 });
});

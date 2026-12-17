import { NextResponse } from "next/server";
import { handle, notFound } from "@/lib/server/errors";
import { countJson, getShared } from "@/lib/server/jobs";

export const GET = handle(async (_request: Request, { params }: { params: Promise<{ token: string }> }) => {
  const { token } = await params;
  const row = await getShared(token);
  if (!row) throw notFound("This link was turned off or doesn't exist.");
  const json = await countJson(row, { urls: true });
  return NextResponse.json({ count: { ...json, shareToken: token, tracksUrl: `/api/v1/counts/${row.id}/tracks?share=${token}` } });
});

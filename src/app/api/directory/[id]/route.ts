import { NextRequest, NextResponse } from "next/server";
import {
  deleteDistributorDirectoryById,
  DistributorDirectoryInput,
  updateDistributorDirectoryById,
} from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as Partial<DistributorDirectoryInput>;
    const item = await updateDistributorDirectoryById(id, body);
    return NextResponse.json({ item, entry: item });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update distributor entry" },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const deleted = await deleteDistributorDirectoryById(id);
    if (!deleted) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete distributor entry" },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { retagExistingDivisions } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST() {
  try {
    const result = await retagExistingDivisions();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to re-tag divisions" },
      { status: 500 }
    );
  }
}

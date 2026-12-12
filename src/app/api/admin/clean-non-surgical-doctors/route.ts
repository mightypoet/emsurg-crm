import { NextResponse } from "next/server";
import { cleanNonSurgicalDoctors } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST() {
  try {
    const result = await cleanNonSurgicalDoctors();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to clean non-surgical doctors" },
      { status: 500 }
    );
  }
}

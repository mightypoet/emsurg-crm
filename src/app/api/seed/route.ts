import { NextResponse } from "next/server";
import { seedSampleData } from "@/lib/seed";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST() {
  try {
    const result = await seedSampleData();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed sample data" },
      { status: 500 }
    );
  }
}

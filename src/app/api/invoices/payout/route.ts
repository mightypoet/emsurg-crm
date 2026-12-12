import { NextRequest, NextResponse } from "next/server";
import { updateDoctorPayoutStatus } from "@/lib/queries";
import { DoctorPayoutStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      invoiceIds?: string[];
      status?: DoctorPayoutStatus;
    };
    if (!Array.isArray(body.invoiceIds) || body.invoiceIds.length === 0 || !body.status) {
      return NextResponse.json(
        { error: "invoiceIds and status ('paid' | 'pending' | 'na') are required" },
        { status: 400 }
      );
    }
    const result = await updateDoctorPayoutStatus(body.invoiceIds, body.status);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update doctor payout status" },
      { status: 500 }
    );
  }
}

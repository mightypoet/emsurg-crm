import { NextRequest, NextResponse } from "next/server";
import { recordInvoicePayment } from "@/lib/queries";
import { PaymentMode } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      amount: number;
      payment_mode: PaymentMode;
      payment_date: string;
      reference_no?: string | null;
      remarks?: string | null;
      cr_note_adjustment?: number;
    };
    const invoice = await recordInvoicePayment(id, body);
    return NextResponse.json({ invoice });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to record payment";
    return NextResponse.json({ error: msg }, { status: msg.includes("not found") ? 404 : 400 });
  }
}

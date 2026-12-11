import { NextRequest, NextResponse } from "next/server";
import { createInvoice, listInvoices } from "@/lib/queries";
import { InvoiceInput } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const monthKey = sp.get("monthKey") || undefined;
    const division = sp.get("division") || undefined;
    const search = sp.get("search") || undefined;
    const instituteName = sp.get("instituteName") || undefined;
    const doctorName = sp.get("doctorName") || undefined;

    const invoices = await listInvoices({ monthKey, division, search, instituteName, doctorName });
    return NextResponse.json({ invoices });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch invoices" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as InvoiceInput;
    const invoice = await createInvoice(body);
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create invoice";
    const status = msg.includes("already exists") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

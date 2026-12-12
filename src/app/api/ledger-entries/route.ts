import { NextRequest, NextResponse } from "next/server";
import {
  createPartyLedgerEntry,
  deletePartyLedgerEntry,
  listPartyLedgerEntries,
} from "@/lib/queries";
import { PartyLedgerVoucherType } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const partyName = req.nextUrl.searchParams.get("partyName") || undefined;
    const entries = await listPartyLedgerEntries(partyName);
    return NextResponse.json({ entries });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load party ledger entries" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      party_name: string;
      entry_date: string;
      voucher_type: PartyLedgerVoucherType;
      voucher_ref?: string | null;
      narration?: string | null;
      debit_amount?: number;
      credit_amount?: number;
      payment_mode?: string | null;
    };
    const entry = await createPartyLedgerEntry(body);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create ledger entry" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    const deleted = await deletePartyLedgerEntry(id);
    if (!deleted) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete ledger entry" },
      { status: 500 }
    );
  }
}

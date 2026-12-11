import { NextRequest, NextResponse } from "next/server";
import {
  listPartyMappings,
  listTallyLedgers,
  TallyLedgerUpsertInput,
  upsertTallyLedgers,
} from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const [ledgers, mappings] = await Promise.all([listTallyLedgers(), listPartyMappings()]);
    return NextResponse.json({ ledgers, mappings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load Tally ledgers" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { rows?: TallyLedgerUpsertInput[] };
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      return NextResponse.json({ error: "No Tally rows provided" }, { status: 400 });
    }
    const result = await upsertTallyLedgers(body.rows);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upsert Tally ledgers" },
      { status: 500 }
    );
  }
}

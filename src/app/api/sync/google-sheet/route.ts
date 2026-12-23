import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { syncGoogleSheetToCrm } from "@/lib/googleSheetSync";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function verifySyncSecret(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const providedSecret = req.headers.get("x-sync-secret");
  const expectedSecret = process.env.SHEET_SYNC_SECRET;

  if (!verifySyncSecret(providedSecret, expectedSecret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      monthTab?: string;
      rows?: unknown[][];
    };

    const monthTab = typeof body.monthTab === "string" ? body.monthTab.trim() : "";
    if (!Array.isArray(body.rows)) {
      return NextResponse.json(
        { ok: false, error: "Invalid payload: expected { monthTab: string, rows: any[][] }" },
        { status: 400 }
      );
    }

    const result = await syncGoogleSheetToCrm(monthTab, body.rows);
    return NextResponse.json({
      ok: true,
      syncedInvoices: result.syncedInvoices,
      syncedItems: result.syncedItems,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed syncing Google Sheet rows" },
      { status: 500 }
    );
  }
}

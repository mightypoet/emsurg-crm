import { NextRequest, NextResponse } from "next/server";
import {
  BulkImportRow,
  GroupedImportInvoice,
  importGroupedInvoices,
  importSheetRows,
} from "@/lib/queries";
import { DivisionName } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      groupedInvoices?: GroupedImportInvoice[];
      rows?: BulkImportRow[];
      autoCreateMissingConfig?: boolean;
      defaultDivision?: DivisionName;
      duplicateMode?: "skip" | "update";
    };

    if (Array.isArray(body.groupedInvoices) && body.groupedInvoices.length > 0) {
      const result = await importGroupedInvoices(body.groupedInvoices, {
        autoCreateMissingConfig: body.autoCreateMissingConfig ?? true,
        duplicateMode: body.duplicateMode ?? "skip",
      });
      return NextResponse.json(result);
    }

    if (Array.isArray(body.rows) && body.rows.length > 0) {
      const result = await importSheetRows(body.rows, {
        autoCreateMissingConfig: body.autoCreateMissingConfig ?? true,
        defaultDivision: body.defaultDivision ?? "Arthroscopy",
        duplicateMode: body.duplicateMode ?? "skip",
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "No invoices or rows provided for import" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import rows" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import {
  FifoBucketScope,
  getLastFifoSettlementBatch,
  runFifoTallySettlement,
  undoLastFifoSettlementBatch,
} from "@/lib/fifoSettle";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const lastBatch = await getLastFifoSettlementBatch();
    return NextResponse.json({ ok: true, lastBatch });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed loading settlement status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      cutoffDate?: string;
      bucket?: FifoBucketScope;
      dryRun?: boolean;
      overflowSingleLedgerDialysis?: boolean;
    };

    const result = await runFifoTallySettlement({
      cutoffDate: body.cutoffDate || "2026-12-23",
      bucket: body.bucket || "BOTH",
      dryRun: body.dryRun ?? true,
      overflowSingleLedgerDialysis: body.overflowSingleLedgerDialysis ?? true,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed running FIFO settlement" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const batchId = req.nextUrl.searchParams.get("batchId")?.trim() || undefined;
    const result = await undoLastFifoSettlementBatch(batchId);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed undoing FIFO settlement" },
      { status: 500 }
    );
  }
}

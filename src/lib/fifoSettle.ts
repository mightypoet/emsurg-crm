import { normPartyKey } from "./analytics";
import { listInvoices, listTallyLedgers } from "./queries";
import { supabase } from "./supabase";
import { deduplicateLatestTallyLedgers } from "./tallyExtractor";
import { InvoiceRecord, PaymentMode, TallyDebtorLedger } from "./types";

export type FifoBucketScope = "DIALYSIS" | "OTHERS" | "BOTH";
export type FifoBucketLabel = "DIALYSIS" | "OTHERS";

const DIALYSIS_MFR_SET = new Set([
  "fluid",
  "dc",
  "fresenius",
  "dialysis",
  "consumables",
  "raw material",
]);

const BATCH_KEY_PREFIX = "__FIFO_BATCH__::";

function round2(n: number): number {
  const v = Number(n || 0);
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/**
 * Strict Dialysis (Fluid) invoice classification:
 * An invoice belongs to Bucket 1 (Dialysis) strictly when `invoice.division === 'Dialysis'`
 * OR its primary (highest-value / first) manufacturer is in
 * ['fluid', 'dc', 'fresenius', 'dialysis', 'consumables', 'raw material'].
 */
export function isDialysisInvoice(inv: InvoiceRecord): boolean {
  if (inv.division === "Dialysis") return true;
  const items = inv.items ?? [];
  if (items.length === 0) return false;

  let primaryMfr = "";
  let bestAmt = -1;
  for (const it of items) {
    const amt = Number(it.amount || 0);
    const mfr = String(it.manufacturer || "").trim();
    if (mfr && (amt > bestAmt || !primaryMfr)) {
      bestAmt = amt;
      primaryMfr = mfr;
    }
  }
  return DIALYSIS_MFR_SET.has(primaryMfr.trim().toLowerCase());
}

export function classifyTallyZoneBucket(zoneGroup: string): FifoBucketLabel | null {
  const z = String(zoneGroup || "").trim().toLowerCase();
  if (!z) return null;
  if (z === "debtors dialysis") return "DIALYSIS";
  if (
    z === "sundry debtors" ||
    z.startsWith("east zone") ||
    z.startsWith("north zone") ||
    z.startsWith("south zone") ||
    z.startsWith("west zone") ||
    z.startsWith("north east zone")
  ) {
    return "OTHERS";
  }
  return null;
}

export interface FifoInvoiceChange {
  invoice_id: string;
  invoice_no: string;
  invoice_date: string;
  institute_name: string;
  division: string;
  bucket: FifoBucketLabel;
  previous_paid_amount: number;
  new_paid_amount: number;
  settled_delta: number;
  previous_payment_mode: PaymentMode;
  new_payment_mode: PaymentMode;
  previous_payment_date: string | null;
  new_payment_date: string;
}

export interface FifoPreviewRow {
  instituteKey: string;
  instituteName: string;
  bucket: FifoBucketLabel;
  tallyZones: string[];
  crmDueCutoff: number;
  tallyClosing: number;
  targetDue: number;
  excessToMarkPaid: number;
  billsSettled: number;
  invoiceNos: string[];
}

export interface FifoSettlementBatchSnapshot {
  batchId: string;
  createdAt: string;
  cutoffDate: string;
  bucket: FifoBucketScope;
  totalBillsSettled: number;
  totalExcessSettled: number;
  institutesAffected: number;
  changes: FifoInvoiceChange[];
  paymentIds: string[];
}

export interface FifoSettleResult {
  ok: true;
  dryRun: boolean;
  cutoffDate: string;
  bucket: FifoBucketScope;
  batchId?: string;
  previewRows: FifoPreviewRow[];
  totals: {
    institutesCount: number;
    totalBillsSettled: number;
    totalExcessSettled: number;
    totalCrmDue: number;
    totalTallyClosing: number;
  };
}

function buildFifoPlan(
  invoices: InvoiceRecord[],
  tallyLedgers: TallyDebtorLedger[],
  cutoffDate: string,
  bucketScope: FifoBucketScope
): { previewRows: FifoPreviewRow[]; changes: FifoInvoiceChange[] } {
  const latestTally = deduplicateLatestTallyLedgers(tallyLedgers);

  // Group mapped Tally closing balances by (bucket, normalized crm_institute_name)
  const tallyGroups = new Map<
    string,
    {
      instituteKey: string;
      instituteName: string;
      bucket: FifoBucketLabel;
      tallyClosing: number;
      zones: Set<string>;
    }
  >();

  for (const row of latestTally) {
    const crmName = String(row.crm_institute_name || "").trim();
    if (!crmName) continue;
    const rowBucket = classifyTallyZoneBucket(row.zone_group);
    if (!rowBucket) continue;
    if (bucketScope !== "BOTH" && rowBucket !== bucketScope) continue;

    const instKey = normPartyKey(crmName);
    const groupKey = `${rowBucket}::${instKey}`;
    if (!tallyGroups.has(groupKey)) {
      tallyGroups.set(groupKey, {
        instituteKey: instKey,
        instituteName: crmName,
        bucket: rowBucket,
        tallyClosing: 0,
        zones: new Set(),
      });
    }
    const g = tallyGroups.get(groupKey)!;
    g.tallyClosing = round2(g.tallyClosing + Number(row.closing_balance || 0));
    g.zones.add(row.zone_group);
  }

  // Group CRM invoices dated <= cutoffDate strictly into (bucket, instituteKey)
  const invoicesByBucketInst = new Map<string, InvoiceRecord[]>();
  for (const inv of invoices) {
    if (!inv.invoice_date || inv.invoice_date > cutoffDate) continue;
    const invBucket: FifoBucketLabel = isDialysisInvoice(inv) ? "DIALYSIS" : "OTHERS";
    if (bucketScope !== "BOTH" && invBucket !== bucketScope) continue;

    const instKey = normPartyKey(inv.institute_name);
    if (!instKey) continue;
    const groupKey = `${invBucket}::${instKey}`;
    if (!invoicesByBucketInst.has(groupKey)) {
      invoicesByBucketInst.set(groupKey, []);
    }
    invoicesByBucketInst.get(groupKey)!.push(inv);
  }

  const previewRows: FifoPreviewRow[] = [];
  const allChanges: FifoInvoiceChange[] = [];

  for (const [groupKey, tGroup] of tallyGroups.entries()) {
    const bucketInvoices = invoicesByBucketInst.get(groupKey) ?? [];
    if (bucketInvoices.length === 0) continue;

    const crmDueCutoff = round2(
      bucketInvoices.reduce((s, inv) => s + Number(inv.pending_due || 0), 0)
    );
    const targetDue = Math.max(0, round2(tGroup.tallyClosing));

    // Skip if CRM due <= targetDue + 1
    if (crmDueCutoff <= targetDue + 1) continue;

    let remainingExcess = round2(crmDueCutoff - targetDue);

    // Strict FIFO order: oldest invoice_date ASC, id ASC
    const unpaidFifo = bucketInvoices
      .filter((inv) => Number(inv.pending_due || 0) > 0.01)
      .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.id.localeCompare(b.id));

    const settledNos: string[] = [];
    let settledForParty = 0;

    for (const inv of unpaidFifo) {
      if (remainingExcess <= 0.01) break;
      const invDue = round2(Number(inv.pending_due || 0));
      if (invDue <= 0.01) continue;

      const applyAmt = round2(Math.min(invDue, remainingExcess));
      if (applyAmt <= 0.01) continue;

      const prevPaid = round2(Number(inv.paid_amount || 0));
      const newPaid = round2(prevPaid + applyAmt);
      const prevMode = inv.payment_mode || "Credit";
      const newMode: PaymentMode =
        prevMode && prevMode !== "Credit" ? prevMode : "Tally Reconciled";

      allChanges.push({
        invoice_id: inv.id,
        invoice_no: inv.invoice_no,
        invoice_date: inv.invoice_date,
        institute_name: inv.institute_name,
        division: inv.division,
        bucket: tGroup.bucket,
        previous_paid_amount: prevPaid,
        new_paid_amount: newPaid,
        settled_delta: applyAmt,
        previous_payment_mode: prevMode,
        new_payment_mode: newMode,
        previous_payment_date: inv.payment_date ?? null,
        new_payment_date: cutoffDate,
      });

      settledNos.push(inv.invoice_no);
      settledForParty = round2(settledForParty + applyAmt);
      remainingExcess = round2(remainingExcess - applyAmt);
    }

    if (settledForParty > 0.01 && settledNos.length > 0) {
      previewRows.push({
        instituteKey: tGroup.instituteKey,
        instituteName: tGroup.instituteName,
        bucket: tGroup.bucket,
        tallyZones: Array.from(tGroup.zones),
        crmDueCutoff,
        tallyClosing: tGroup.tallyClosing,
        targetDue,
        excessToMarkPaid: settledForParty,
        billsSettled: settledNos.length,
        invoiceNos: settledNos,
      });
    }
  }

  previewRows.sort((a, b) => b.excessToMarkPaid - a.excessToMarkPaid);
  return { previewRows, changes: allChanges };
}

export async function runFifoTallySettlement(params: {
  cutoffDate?: string;
  bucket?: FifoBucketScope;
  dryRun?: boolean;
}): Promise<FifoSettleResult> {
  const cutoffDate = (params.cutoffDate || "2026-12-23").trim() || "2026-12-23";
  const bucket: FifoBucketScope =
    params.bucket === "DIALYSIS" || params.bucket === "OTHERS" ? params.bucket : "BOTH";
  const dryRun = Boolean(params.dryRun);

  const [invoices, tallyLedgers] = await Promise.all([listInvoices(), listTallyLedgers()]);
  const { previewRows, changes } = buildFifoPlan(invoices, tallyLedgers, cutoffDate, bucket);

  const totals = {
    institutesCount: previewRows.length,
    totalBillsSettled: changes.length,
    totalExcessSettled: round2(previewRows.reduce((s, r) => s + r.excessToMarkPaid, 0)),
    totalCrmDue: round2(previewRows.reduce((s, r) => s + r.crmDueCutoff, 0)),
    totalTallyClosing: round2(previewRows.reduce((s, r) => s + r.tallyClosing, 0)),
  };

  if (dryRun || changes.length === 0) {
    return {
      ok: true,
      dryRun: true,
      cutoffDate,
      bucket,
      previewRows,
      totals,
    };
  }

  const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // Apply updates to invoices in batches of 50 parallel updates
  for (let i = 0; i < changes.length; i += 50) {
    const slice = changes.slice(i, i + 50);
    const results = await Promise.all(
      slice.map((ch) =>
        supabase
          .from("invoices")
          .update({
            paid_amount: ch.new_paid_amount,
            payment_mode: ch.new_payment_mode,
            payment_date: ch.new_payment_date,
          })
          .eq("id", ch.invoice_id)
      )
    );
    for (const r of results) {
      if (r.error) throw new Error(`FIFO invoice update failed: ${r.error.message}`);
    }
  }

  // Insert payment audit entries marked [TALLY_RECONCILED]
  const insertedPaymentIds: string[] = [];
  const paymentPayloads = changes.map((ch) => ({
    invoice_id: ch.invoice_id,
    payment_date: ch.new_payment_date,
    amount: ch.settled_delta,
    payment_mode: ch.new_payment_mode,
    notes: `[TALLY_RECONCILED] FIFO Batch ${batchId} (${ch.bucket})`,
  }));

  for (let i = 0; i < paymentPayloads.length; i += 300) {
    const slice = paymentPayloads.slice(i, i + 300);
    const { data, error } = await supabase.from("invoice_payments").insert(slice).select("id");
    if (error) throw new Error(`FIFO payment log failed: ${error.message}`);
    for (const row of data ?? []) {
      if (row.id) insertedPaymentIds.push(row.id);
    }
  }

  // Persist reversible batch snapshot for 1-click Undo
  const snapshot: FifoSettlementBatchSnapshot = {
    batchId,
    createdAt: new Date().toISOString(),
    cutoffDate,
    bucket,
    totalBillsSettled: totals.totalBillsSettled,
    totalExcessSettled: totals.totalExcessSettled,
    institutesAffected: totals.institutesCount,
    changes,
    paymentIds: insertedPaymentIds,
  };

  const { error: snapErr } = await supabase.from("party_name_mappings").upsert(
    {
      tally_party_name: `${BATCH_KEY_PREFIX}${batchId}`,
      crm_institute_name: JSON.stringify(snapshot),
    },
    { onConflict: "tally_party_name" }
  );
  if (snapErr) throw new Error(`Failed saving settlement undo snapshot: ${snapErr.message}`);

  return {
    ok: true,
    dryRun: false,
    cutoffDate,
    bucket,
    batchId,
    previewRows,
    totals,
  };
}

export async function getLastFifoSettlementBatch(): Promise<
  Omit<FifoSettlementBatchSnapshot, "changes" | "paymentIds"> | null
> {
  const { data, error } = await supabase
    .from("party_name_mappings")
    .select("tally_party_name, crm_institute_name, created_at")
    .like("tally_party_name", `${BATCH_KEY_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) throw new Error(error.message);
  const row = (data ?? [])[0];
  if (!row) return null;

  try {
    const parsed = JSON.parse(row.crm_institute_name) as FifoSettlementBatchSnapshot;
    return {
      batchId: parsed.batchId,
      createdAt: parsed.createdAt || row.created_at,
      cutoffDate: parsed.cutoffDate,
      bucket: parsed.bucket,
      totalBillsSettled: parsed.totalBillsSettled,
      totalExcessSettled: parsed.totalExcessSettled,
      institutesAffected: parsed.institutesAffected,
    };
  } catch {
    return null;
  }
}

export async function undoLastFifoSettlementBatch(
  requestedBatchId?: string
): Promise<{
  ok: true;
  undoneBatchId: string;
  restoredInvoices: number;
  restoredAmount: number;
}> {
  let query = supabase
    .from("party_name_mappings")
    .select("id, tally_party_name, crm_institute_name, created_at");

  if (requestedBatchId) {
    query = query.eq("tally_party_name", `${BATCH_KEY_PREFIX}${requestedBatchId}`);
  } else {
    query = query
      .like("tally_party_name", `${BATCH_KEY_PREFIX}%`)
      .order("created_at", { ascending: false })
      .limit(1);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const row = (data ?? [])[0];
  if (!row) {
    throw new Error("No previous FIFO Tally settlement batch found to undo.");
  }

  const snapshot = JSON.parse(row.crm_institute_name) as FifoSettlementBatchSnapshot;

  // Restore every invoice's exact previous paid_amount, payment_mode, and payment_date
  for (let i = 0; i < snapshot.changes.length; i += 50) {
    const slice = snapshot.changes.slice(i, i + 50);
    const results = await Promise.all(
      slice.map((ch) =>
        supabase
          .from("invoices")
          .update({
            paid_amount: ch.previous_paid_amount,
            payment_mode: ch.previous_payment_mode,
            payment_date: ch.previous_payment_date,
          })
          .eq("id", ch.invoice_id)
      )
    );
    for (const r of results) {
      if (r.error) throw new Error(`Undo invoice restore failed: ${r.error.message}`);
    }
  }

  // Remove the batch's invoice_payments rows
  const paymentIds = snapshot.paymentIds ?? [];
  for (let i = 0; i < paymentIds.length; i += 150) {
    const slice = paymentIds.slice(i, i + 150);
    const { error: delPayErr } = await supabase.from("invoice_payments").delete().in("id", slice);
    if (delPayErr) throw new Error(`Failed deleting batch payment logs: ${delPayErr.message}`);
  }

  // Fallback cleanup by note marker in case paymentIds were truncated
  await supabase
    .from("invoice_payments")
    .delete()
    .ilike("notes", `%FIFO Batch ${snapshot.batchId}%`);

  // Delete the batch snapshot record
  await supabase.from("party_name_mappings").delete().eq("id", row.id);

  return {
    ok: true,
    undoneBatchId: snapshot.batchId,
    restoredInvoices: snapshot.changes.length,
    restoredAmount: snapshot.totalExcessSettled,
  };
}

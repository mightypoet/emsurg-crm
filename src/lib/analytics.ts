import { daysBetween, DIVISIONS, FY_MONTHS } from "./format";
import { inferItemDivision } from "./normalize";
import { resolveCanonicalCrmInstituteName } from "./normalize";
import { deduplicateLatestTallyLedgers, parsePeriodEndDateScore } from "./tallyExtractor";
import {
  DistributorDirectoryEntry,
  DivisionName,
  InvoiceRecord,
  MonthlyMetric,
  PartyLedgerEntryRecord,
  TallyDebtorLedger,
} from "./types";

export interface ExecutiveSummary {
  billed: number;
  collected: number;
  due: number;
  baseAmount: number;
  crNote: number;
  creditAdjustmentTotal: number;
  openBalanceCount: number;
  doctorPayout: number;
  doctorPayoutPaid: number;
  doctorPayoutPending: number;
  efficiency: number;
  invoiceCount: number;
  unitsSold: number;
  monthly: MonthlyMetric[];
  divisions: {
    division: DivisionName;
    billed: number;
    collected: number;
    due: number;
    doctorPayout: number;
    efficiency: number;
    invoiceCount: number;
    unitsSold: number;
    sharePercent: number;
  }[];
}

export function computeExecutiveSummary(invoices: InvoiceRecord[]): ExecutiveSummary {
  const byMonth = new Map<string, MonthlyMetric>();
  for (const m of FY_MONTHS) {
    byMonth.set(m.monthKey, {
      monthKey: m.monthKey,
      financialMonth: m.financialMonth,
      shortLabel: m.shortLabel,
      invoiceCount: 0,
      unitsSold: 0,
      baseAmount: 0,
      crNote: 0,
      billed: 0,
      collected: 0,
      due: 0,
      doctorPayout: 0,
      efficiency: 0,
    });
  }

  const divMap = new Map<
    DivisionName,
    { billed: number; collected: number; due: number; doctorPayout: number; invoiceCount: number; unitsSold: number }
  >();
  for (const d of DIVISIONS) {
    divMap.set(d, { billed: 0, collected: 0, due: 0, doctorPayout: 0, invoiceCount: 0, unitsSold: 0 });
  }

  let baseAmount = 0;
  let crNote = 0;
  let collected = 0;
  let creditAdjustmentTotal = 0;
  let openBalanceCount = 0;
  let doctorPayout = 0;
  let doctorPayoutPaid = 0;
  let doctorPayoutPending = 0;
  let unitsSold = 0;

  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

  for (const inv of invoices) {
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    const payout = Number(inv.doctor_payout || 0);
    const invBase = Number(inv.base_amount || 0);
    const invCr = Number(inv.cr_note || 0);
    const invBilled = round2(invBase - invCr);
    const invPaid = Number(inv.paid_amount || 0);
    const invDue = round2(invBilled - invPaid);

    baseAmount += invBase;
    crNote += invCr;
    collected += invPaid;
    if (invDue > 0.5) openBalanceCount += 1;
    if (invDue < -0.5) creditAdjustmentTotal += invDue;
    doctorPayout += payout;
    if (payout > 0) {
      if (inv.doctor_payout_status === "paid") doctorPayoutPaid += payout;
      else doctorPayoutPending += payout;
    }
    unitsSold += qty;

    const mEntry = byMonth.get(inv.month_key);
    if (mEntry) {
      mEntry.invoiceCount += 1;
      mEntry.unitsSold += qty;
      mEntry.baseAmount += invBase;
      mEntry.crNote += invCr;
      mEntry.collected += invPaid;
      mEntry.doctorPayout += payout;
    }

    const dEntry = divMap.get(inv.division);
    if (dEntry) {
      dEntry.invoiceCount += 1;
      dEntry.billed += invBilled;
      dEntry.collected += invPaid;
      dEntry.due += invDue;
      dEntry.doctorPayout += payout;
    }
    for (const it of inv.items) {
      const itemDiv = inferItemDivision(it, inv.division);
      const itemDivEntry = divMap.get(itemDiv);
      if (itemDivEntry) {
        itemDivEntry.unitsSold += Number(it.qty || 0);
      }
    }
  }

  baseAmount = round2(baseAmount);
  crNote = round2(crNote);
  const billed = round2(baseAmount - crNote);
  collected = round2(collected);
  const due = round2(billed - collected);
  creditAdjustmentTotal = round2(creditAdjustmentTotal);

  const monthly = Array.from(byMonth.values()).map((m) => {
    const mBase = round2(m.baseAmount);
    const mCr = round2(m.crNote);
    const mBilled = round2(mBase - mCr);
    const mCollected = round2(m.collected);
    const mDue = round2(mBilled - mCollected);
    return {
      ...m,
      baseAmount: mBase,
      crNote: mCr,
      billed: mBilled,
      collected: mCollected,
      due: mDue,
      efficiency: mBilled > 0 ? (mCollected / mBilled) * 100 : 0,
    };
  });

  const divisions = DIVISIONS.map((d) => {
    const entry = divMap.get(d)!;
    const dBilled = round2(entry.billed);
    const dCollected = round2(entry.collected);
    const dDue = round2(dBilled - dCollected);
    return {
      division: d,
      ...entry,
      billed: dBilled,
      collected: dCollected,
      due: dDue,
      efficiency: dBilled > 0 ? (dCollected / dBilled) * 100 : 0,
      sharePercent: billed > 0 ? (dBilled / billed) * 100 : 0,
    };
  });

  return {
    billed,
    collected,
    due,
    baseAmount,
    crNote,
    creditAdjustmentTotal,
    openBalanceCount,
    doctorPayout,
    doctorPayoutPaid,
    doctorPayoutPending,
    efficiency: billed > 0 ? (collected / billed) * 100 : 0,
    invoiceCount: invoices.length,
    unitsSold,
    monthly,
    divisions,
  };
}

export interface DoctorLeaderboardRow {
  doctorId: string;
  doctorName: string;
  billed: number;
  collected: number;
  due: number;
  doctorPayout: number;
  doctorPayoutPaid: number;
  doctorPayoutPending: number;
  payoutInvoiceIds: string[];
  pendingPayoutInvoiceIds: string[];
  casesCount: number;
  unitsSold: number;
  avgCaseValue: number;
  topCaseType: string;
  topInstitute: string;
  monthlyBreakdown: {
    monthKey: string;
    shortLabel: string;
    cases: number;
    qty: number;
    billed: number;
  }[];
}

export function computeDoctorAnalytics(
  invoices: InvoiceRecord[],
  options?: {
    division?: string;
    fromMonth?: string;
    toMonth?: string;
    caseType?: string;
  }
): DoctorLeaderboardRow[] {
  const fromKey = options?.fromMonth || "2026-04";
  const toKey = options?.toMonth || "2027-03";

  const filtered = invoices.filter((inv) => {
    if (options?.division && options.division !== "ALL" && inv.division !== options.division) return false;
    if (options?.caseType && options.caseType !== "ALL" && inv.case_type_name !== options.caseType) return false;
    if (inv.month_key < fromKey || inv.month_key > toKey) return false;
    return true;
  });

  const activeMonths = FY_MONTHS.filter((m) => m.monthKey >= fromKey && m.monthKey <= toKey);

  const map = new Map<
    string,
    {
      doctorId: string;
      doctorName: string;
      billed: number;
      collected: number;
      due: number;
      doctorPayout: number;
      doctorPayoutPaid: number;
      doctorPayoutPending: number;
      payoutInvoiceIds: string[];
      pendingPayoutInvoiceIds: string[];
      casesCount: number;
      unitsSold: number;
      caseCounts: Map<string, number>;
      instCounts: Map<string, number>;
      months: Map<string, { cases: number; qty: number; billed: number }>;
    }
  >();

  for (const inv of filtered) {
    if (!inv.doctor_name || !inv.doctor_name.trim()) continue;
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    const payout = Number(inv.doctor_payout || 0);
    if (!map.has(inv.doctor_id)) {
      const mMap = new Map<string, { cases: number; qty: number; billed: number }>();
      for (const m of activeMonths) {
        mMap.set(m.monthKey, { cases: 0, qty: 0, billed: 0 });
      }
      map.set(inv.doctor_id, {
        doctorId: inv.doctor_id,
        doctorName: inv.doctor_name,
        billed: 0,
        collected: 0,
        due: 0,
        doctorPayout: 0,
        doctorPayoutPaid: 0,
        doctorPayoutPending: 0,
        payoutInvoiceIds: [],
        pendingPayoutInvoiceIds: [],
        casesCount: 0,
        unitsSold: 0,
        caseCounts: new Map(),
        instCounts: new Map(),
        months: mMap,
      });
    }

    const rec = map.get(inv.doctor_id)!;
    rec.billed += inv.net_total;
    rec.collected += inv.paid_amount;
    rec.due += inv.pending_due;
    rec.doctorPayout += payout;
    if (payout > 0) {
      rec.payoutInvoiceIds.push(inv.id);
      if (inv.doctor_payout_status === "paid") {
        rec.doctorPayoutPaid += payout;
      } else {
        rec.doctorPayoutPending += payout;
        rec.pendingPayoutInvoiceIds.push(inv.id);
      }
    }
    rec.casesCount += 1;
    rec.unitsSold += qty;
    rec.caseCounts.set(inv.case_type_name, (rec.caseCounts.get(inv.case_type_name) ?? 0) + 1);
    rec.instCounts.set(inv.institute_name, (rec.instCounts.get(inv.institute_name) ?? 0) + inv.net_total);

    const mm = rec.months.get(inv.month_key);
    if (mm) {
      mm.cases += 1;
      mm.qty += qty;
      mm.billed += inv.net_total;
    }
  }

  return Array.from(map.values())
    .map((r) => {
      let topCaseType = "—";
      let maxCase = -1;
      for (const [k, v] of r.caseCounts) {
        if (v > maxCase) {
          maxCase = v;
          topCaseType = k;
        }
      }
      let topInstitute = "—";
      let maxInst = -1;
      for (const [k, v] of r.instCounts) {
        if (v > maxInst) {
          maxInst = v;
          topInstitute = k;
        }
      }
      return {
        doctorId: r.doctorId,
        doctorName: r.doctorName,
        billed: r.billed,
        collected: r.collected,
        due: r.due,
        doctorPayout: r.doctorPayout,
        doctorPayoutPaid: r.doctorPayoutPaid,
        doctorPayoutPending: r.doctorPayoutPending,
        payoutInvoiceIds: r.payoutInvoiceIds,
        pendingPayoutInvoiceIds: r.pendingPayoutInvoiceIds,
        casesCount: r.casesCount,
        unitsSold: r.unitsSold,
        avgCaseValue: r.casesCount > 0 ? r.billed / r.casesCount : 0,
        topCaseType,
        topInstitute,
        monthlyBreakdown: activeMonths.map((m) => {
          const mm = r.months.get(m.monthKey) ?? { cases: 0, qty: 0, billed: 0 };
          return {
            monthKey: m.monthKey,
            shortLabel: m.shortLabel,
            cases: mm.cases,
            qty: mm.qty,
            billed: mm.billed,
          };
        }),
      };
    })
    .sort((a, b) => b.billed - a.billed);
}

export interface InstituteRankRow {
  instituteId: string;
  instituteName: string;
  invoiceCount: number;
  unitsSold: number;
  baseAmount: number;
  crNote: number;
  billed: number;
  collected: number;
  due: number;
  efficiency: number;
  ageing: {
    bucket0_30: number;
    bucket31_60: number;
    bucket61_90: number;
    bucket90Plus: number;
  };
}

export function computeInstituteAnalytics(
  invoices: InvoiceRecord[],
  refDate = "2026-12-10"
): InstituteRankRow[] {
  const map = new Map<string, InstituteRankRow>();

  for (const inv of invoices) {
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    if (!map.has(inv.institute_id)) {
      map.set(inv.institute_id, {
        instituteId: inv.institute_id,
        instituteName: inv.institute_name,
        invoiceCount: 0,
        unitsSold: 0,
        baseAmount: 0,
        crNote: 0,
        billed: 0,
        collected: 0,
        due: 0,
        efficiency: 0,
        ageing: { bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0 },
      });
    }
    const row = map.get(inv.institute_id)!;
    row.invoiceCount += 1;
    row.unitsSold += qty;
    row.baseAmount += inv.base_amount;
    row.crNote += inv.cr_note;
    row.billed += inv.net_total;
    row.collected += inv.paid_amount;
    row.due += inv.pending_due;

    if (inv.pending_due > 0) {
      const age = daysBetween(inv.invoice_date, refDate);
      if (age <= 30) row.ageing.bucket0_30 += inv.pending_due;
      else if (age <= 60) row.ageing.bucket31_60 += inv.pending_due;
      else if (age <= 90) row.ageing.bucket61_90 += inv.pending_due;
      else row.ageing.bucket90Plus += inv.pending_due;
    }
  }

  return Array.from(map.values())
    .map((r) => ({
      ...r,
      efficiency: r.billed > 0 ? (r.collected / r.billed) * 100 : 0,
    }))
    .sort((a, b) => b.billed - a.billed);
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: "INVOICE" | "CREDIT_NOTE" | "PAYMENT";
  invoiceNo: string;
  invoiceId: string;
  particulars: string;
  doctorName: string;
  caseType: string;
  debit: number;
  credit: number;
  runningBalance: number;
  ageDays?: number;
  pendingOnInvoice?: number;
}

export function buildPartyLedger(
  invoices: InvoiceRecord[],
  instituteId: string,
  refDate = "2026-12-10"
): {
  entries: LedgerEntry[];
  summary: InstituteRankRow | null;
  instituteInvoices: InvoiceRecord[];
} {
  const instInvoices = invoices
    .filter((i) => i.institute_id === instituteId)
    .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.id.localeCompare(b.id));

  const summary = computeInstituteAnalytics(instInvoices, refDate)[0] ?? null;

  interface RawTx {
    id: string;
    date: string;
    order: number;
    type: "INVOICE" | "CREDIT_NOTE" | "PAYMENT";
    invoiceNo: string;
    invoiceId: string;
    particulars: string;
    doctorName: string;
    caseType: string;
    debit: number;
    credit: number;
    ageDays?: number;
    pendingOnInvoice?: number;
  }

  const raw: RawTx[] = [];
  for (const inv of instInvoices) {
    const itemSummary = inv.items.map((it) => `${it.product_name} ×${it.qty}`).join(", ");
    raw.push({
      id: `inv-${inv.id}`,
      date: inv.invoice_date,
      order: 1,
      type: "INVOICE",
      invoiceNo: inv.invoice_no,
      invoiceId: inv.id,
      particulars: `${inv.division} • ${itemSummary}`,
      doctorName: inv.doctor_name,
      caseType: inv.case_type_name,
      debit: inv.base_amount,
      credit: 0,
      ageDays: inv.pending_due > 0 ? daysBetween(inv.invoice_date, refDate) : 0,
      pendingOnInvoice: inv.pending_due,
    });

    if (inv.cr_note > 0) {
      raw.push({
        id: `cr-${inv.id}`,
        date: inv.invoice_date,
        order: 2,
        type: "CREDIT_NOTE",
        invoiceNo: inv.invoice_no,
        invoiceId: inv.id,
        particulars: `Credit Note / Adjustment against ${inv.invoice_no}`,
        doctorName: inv.doctor_name,
        caseType: inv.case_type_name,
        debit: 0,
        credit: inv.cr_note,
      });
    }

    for (const pay of inv.payments ?? []) {
      raw.push({
        id: `pay-${pay.id}`,
        date: pay.payment_date,
        order: 3,
        type: "PAYMENT",
        invoiceNo: inv.invoice_no,
        invoiceId: inv.id,
        particulars: `Payment via ${pay.payment_mode}${pay.notes ? ` — ${pay.notes}` : ""}`,
        doctorName: inv.doctor_name,
        caseType: inv.case_type_name,
        debit: 0,
        credit: pay.amount,
      });
    }
  }

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

  let balance = 0;
  const entries: LedgerEntry[] = raw.map((tx) => {
    balance += tx.debit - tx.credit;
    return {
      ...tx,
      runningBalance: Math.max(0, balance),
    };
  });

  return { entries, summary, instituteInvoices: instInvoices };
}

export interface ProductAnalyticsResult {
  byProduct: {
    productId: string;
    productName: string;
    manufacturerName: string;
    divisions: string[];
    unitsSold: number;
    revenue: number;
    invoiceCount: number;
  }[];
  byManufacturer: {
    manufacturerId: string;
    manufacturerName: string;
    unitsSold: number;
    revenue: number;
    invoiceCount: number;
    sharePercent: number;
  }[];
  byCaseType: {
    caseTypeId: string;
    caseTypeName: string;
    casesCount: number;
    unitsSold: number;
    billed: number;
    collected: number;
    due: number;
  }[];
}

export function computeProductAnalytics(
  invoices: InvoiceRecord[],
  options?: { divisionFilter?: DivisionName }
): ProductAnalyticsResult {
  const prodMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      manufacturerName: string;
      divisions: Set<string>;
      unitsSold: number;
      revenue: number;
      invoices: Set<string>;
    }
  >();

  const mfrMap = new Map<
    string,
    {
      manufacturerId: string;
      manufacturerName: string;
      unitsSold: number;
      revenue: number;
      invoices: Set<string>;
    }
  >();

  const caseMap = new Map<
    string,
    {
      caseTypeId: string;
      caseTypeName: string;
      casesCount: number;
      unitsSold: number;
      billed: number;
      collected: number;
      due: number;
    }
  >();

  let totalItemRevenue = 0;

  for (const inv of invoices) {
    const invQty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    const caseLabel = (inv.case_type_name || "").trim() || "Direct / Non-Surgical";
    const caseKey = caseLabel.toLowerCase();
    if (!caseMap.has(caseKey)) {
      caseMap.set(caseKey, {
        caseTypeId: caseLabel,
        caseTypeName: caseLabel,
        casesCount: 0,
        unitsSold: 0,
        billed: 0,
        collected: 0,
        due: 0,
      });
    }
    const cRec = caseMap.get(caseKey)!;
    cRec.casesCount += 1;
    cRec.unitsSold += invQty;
    cRec.billed += inv.net_total;
    cRec.collected += inv.paid_amount;
    cRec.due += inv.pending_due;

    for (const it of inv.items) {
      if (options?.divisionFilter) {
        const itemDiv = inferItemDivision(it, inv.division);
        if (itemDiv !== options.divisionFilter) continue;
      }
      totalItemRevenue += it.amount;
      const prodKey = it.product_name.toLowerCase();
      const mfrName = it.manufacturer || it.manufacturer_name || "Unknown";
      const mfrKey = mfrName.toLowerCase();

      if (!prodMap.has(prodKey)) {
        prodMap.set(prodKey, {
          productId: it.product_name,
          productName: it.product_name || "Unknown",
          manufacturerName: mfrName,
          divisions: new Set(),
          unitsSold: 0,
          revenue: 0,
          invoices: new Set(),
        });
      }
      const p = prodMap.get(prodKey)!;
      p.divisions.add(inv.division);
      p.unitsSold += it.qty;
      p.revenue += it.amount;
      p.invoices.add(inv.id);

      if (!mfrMap.has(mfrKey)) {
        mfrMap.set(mfrKey, {
          manufacturerId: mfrName,
          manufacturerName: mfrName,
          unitsSold: 0,
          revenue: 0,
          invoices: new Set(),
        });
      }
      const m = mfrMap.get(mfrKey)!;
      m.unitsSold += it.qty;
      m.revenue += it.amount;
      m.invoices.add(inv.id);
    }
  }

  return {
    byProduct: Array.from(prodMap.values())
      .map((p) => ({
        productId: p.productId,
        productName: p.productName,
        manufacturerName: p.manufacturerName,
        divisions: Array.from(p.divisions),
        unitsSold: p.unitsSold,
        revenue: p.revenue,
        invoiceCount: p.invoices.size,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    byManufacturer: Array.from(mfrMap.values())
      .map((m) => ({
        manufacturerId: m.manufacturerId,
        manufacturerName: m.manufacturerName,
        unitsSold: m.unitsSold,
        revenue: m.revenue,
        invoiceCount: m.invoices.size,
        sharePercent: totalItemRevenue > 0 ? (m.revenue / totalItemRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    byCaseType: Array.from(caseMap.values()).sort((a, b) => b.billed - a.billed),
  };
}

export function normPartyKey(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function formatInvoiceNarration(inv: InvoiceRecord): string {
  const itemSummary = (inv.items ?? [])
    .filter((it) => it.product_name && it.product_name.trim() !== "")
    .map((it) => `${it.product_name.trim()} ×${it.qty}`)
    .join(", ");
  const cleanCase =
    inv.case_type_name &&
    inv.case_type_name.trim() !== "" &&
    inv.case_type_name.trim().toLowerCase() !== "unspecified"
      ? inv.case_type_name.trim()
      : "";
  const prefix = cleanCase ? `${inv.division} • ${cleanCase}` : "CRM Sales";
  return itemSummary ? `${prefix} — ${itemSummary}` : prefix;
}

export interface UnifiedPartySummary {
  partyKey: string;
  partyName: string;
  partyType: string;
  division: string;
  zone: string;
  region: string;
  pocName: string;
  pocPhone: string;
  creditDays: number;
  isDirectoryMapped: boolean;
  openingBalance: number;
  invoiceCount: number;
  unitsSold: number;
  billedBase: number;
  billedNet: number;
  crNote: number;
  invoicePaid: number;
  manualReceipts: number;
  manualCreditNotes: number;
  totalDebit: number;
  totalCredit: number;
  netClosingBalance: number;
  tallyClosingBalance: number | null;
  ageing: {
    bucket0_30: number;
    bucket31_60: number;
    bucket61_90: number;
    bucket90Plus: number;
  };
}

export interface UnifiedLedgerEntry {
  id: string;
  source: "OPENING" | "INVOICE" | "CR_NOTE" | "INVOICE_PAYMENT" | "MANUAL_LEDGER";
  manualEntryId?: string;
  date: string;
  voucherType: string;
  voucherRef: string;
  narration: string;
  paymentMode: string;
  doctorName: string;
  debit: number;
  credit: number;
  runningBalance: number;
  ageDays?: number;
}

export interface UnifiedPartyLedgerResult {
  summary: UnifiedPartySummary;
  directoryEntry: DistributorDirectoryEntry | null;
  entries: UnifiedLedgerEntry[];
  partyInvoices: InvoiceRecord[];
}

export interface UnifiedLedgerSources {
  invoices: InvoiceRecord[];
  distributorDirectory?: DistributorDirectoryEntry[];
  tallyLedgers?: TallyDebtorLedger[];
  partyLedgerEntries?: PartyLedgerEntryRecord[];
  refDate?: string;
}

function resolveOpeningBalanceForParty(
  partyKey: string,
  dirEntry: DistributorDirectoryEntry | null,
  tallyRows: TallyDebtorLedger[],
  manualEntries: PartyLedgerEntryRecord[]
): { openingBalance: number; hasManualOpening: boolean } {
  const manualOpeningRows = manualEntries.filter((e) => e.voucher_type === "Opening Balance");
  if (manualOpeningRows.length > 0) {
    const manualOpening = manualOpeningRows.reduce(
      (s, e) => s + Number(e.debit_amount || 0) - Number(e.credit_amount || 0),
      0
    );
    return { openingBalance: manualOpening, hasManualOpening: true };
  }
  if (dirEntry && Number(dirEntry.opening_balance_apr26 || 0) !== 0) {
    return { openingBalance: Number(dirEntry.opening_balance_apr26 || 0), hasManualOpening: false };
  }
  const tallyOpening = tallyRows
    .filter((t) => normPartyKey(t.crm_institute_name || t.tally_party_name) === partyKey)
    .reduce((s, t) => s + Number(t.opening_balance || 0), 0);
  return {
    openingBalance: dirEntry ? Number(dirEntry.opening_balance_apr26 || 0) || tallyOpening : tallyOpening,
    hasManualOpening: false,
  };
}

export function buildUnifiedPartyLedger(
  partyNameOrKey: string,
  sources: UnifiedLedgerSources
): UnifiedPartyLedgerResult {
  const refDate = sources.refDate || new Date().toISOString().slice(0, 10);
  const targetKey = normPartyKey(partyNameOrKey);

  const dirList = sources.distributorDirectory ?? [];
  const tallyList = deduplicateLatestTallyLedgers(sources.tallyLedgers ?? []);
  const manualList = sources.partyLedgerEntries ?? [];

  const dirEntry = dirList.find((d) => normPartyKey(d.party_name) === targetKey) ?? null;
  const partyInvoices = sources.invoices
    .filter(
      (inv) => normPartyKey(resolveCanonicalCrmInstituteName(inv.institute_name)) === targetKey
    )
    .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.id.localeCompare(b.id));
  const partyTallyRows = tallyList.filter(
    (t) => normPartyKey(t.crm_institute_name || t.tally_party_name) === targetKey
  );
  const partyManualRows = manualList
    .filter((e) => normPartyKey(e.party_name) === targetKey)
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.id.localeCompare(b.id));

  const canonicalName =
    dirEntry?.party_name ||
    (partyInvoices[0] ? resolveCanonicalCrmInstituteName(partyInvoices[0].institute_name) : "") ||
    partyTallyRows[0]?.crm_institute_name ||
    partyManualRows[0]?.party_name ||
    partyNameOrKey;

  const { openingBalance, hasManualOpening } = resolveOpeningBalanceForParty(
    targetKey,
    dirEntry,
    partyTallyRows,
    partyManualRows
  );

  interface RawUnifiedTx {
    id: string;
    source: UnifiedLedgerEntry["source"];
    manualEntryId?: string;
    date: string;
    order: number;
    voucherType: string;
    voucherRef: string;
    narration: string;
    paymentMode: string;
    doctorName: string;
    debit: number;
    credit: number;
    ageDays?: number;
  }

  const raw: RawUnifiedTx[] = [];

  if (!hasManualOpening && openingBalance !== 0) {
    raw.push({
      id: `op-${targetKey}`,
      source: "OPENING",
      date: "2026-04-01",
      order: 0,
      voucherType: "Opening Balance",
      voucherRef: "OP-BAL-APR26",
      narration: dirEntry
        ? "Opening Balance (Distributor Directory • 01 Apr 2026)"
        : "Opening Balance (Tally Brought Forward • 01 Apr 2026)",
      paymentMode: "B/F",
      doctorName: "—",
      debit: openingBalance > 0 ? openingBalance : 0,
      credit: openingBalance < 0 ? Math.abs(openingBalance) : 0,
      ageDays: openingBalance > 0 ? daysBetween("2026-04-01", refDate) : 0,
    });
  }

  let billedBase = 0;
  let billedNet = 0;
  let crNote = 0;
  let invoicePaid = 0;
  let unitsSold = 0;

  const fifoDebits: { date: string; amount: number }[] = [];
  if (!hasManualOpening && openingBalance > 0) {
    fifoDebits.push({ date: "2026-04-01", amount: openingBalance });
  }

  for (const inv of partyInvoices) {
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    unitsSold += qty;
    billedBase += inv.base_amount;
    billedNet += inv.net_total;
    crNote += inv.cr_note;
    invoicePaid += inv.paid_amount;

    if (inv.base_amount > 0) {
      fifoDebits.push({ date: inv.invoice_date, amount: inv.base_amount });
    }

    raw.push({
      id: `inv-${inv.id}`,
      source: "INVOICE",
      date: inv.invoice_date,
      order: 1,
      voucherType: "Sales Invoice",
      voucherRef: inv.invoice_no,
      narration: formatInvoiceNarration(inv),
      paymentMode: inv.payment_mode,
      doctorName: inv.doctor_name || "—",
      debit: inv.base_amount,
      credit: 0,
      ageDays: inv.pending_due > 0 ? daysBetween(inv.invoice_date, refDate) : 0,
    });

    if (inv.cr_note > 0) {
      raw.push({
        id: `cr-${inv.id}`,
        source: "CR_NOTE",
        date: inv.invoice_date,
        order: 2,
        voucherType: "Credit Note",
        voucherRef: `CN/${inv.invoice_no}`,
        narration: `Credit Note / Adjustment against ${inv.invoice_no}`,
        paymentMode: "Credit Note",
        doctorName: inv.doctor_name || "—",
        debit: 0,
        credit: inv.cr_note,
      });
    }

    const payments = inv.payments ?? [];
    let loggedPaySum = 0;
    for (const pay of payments) {
      loggedPaySum += Number(pay.amount || 0);
      raw.push({
        id: `pay-${pay.id}`,
        source: "INVOICE_PAYMENT",
        date: pay.payment_date,
        order: 3,
        voucherType: "Receipt",
        voucherRef: inv.invoice_no,
        narration: `Payment via ${pay.payment_mode}${pay.notes ? ` — ${pay.notes}` : ""}`,
        paymentMode: pay.payment_mode,
        doctorName: inv.doctor_name || "—",
        debit: 0,
        credit: Number(pay.amount || 0),
      });
    }

    const unloggedPaid = Math.max(0, Number(inv.paid_amount || 0) - loggedPaySum);
    if (unloggedPaid > 0.01) {
      raw.push({
        id: `pay-diff-${inv.id}`,
        source: "INVOICE_PAYMENT",
        date: inv.payment_date || inv.invoice_date,
        order: 3,
        voucherType: "Receipt",
        voucherRef: inv.invoice_no,
        narration: `Payment recorded on invoice (${inv.payment_mode})`,
        paymentMode: inv.payment_mode,
        doctorName: inv.doctor_name || "—",
        debit: 0,
        credit: unloggedPaid,
      });
    }
  }

  let manualReceipts = 0;
  let manualCreditNotes = 0;
  for (const m of partyManualRows) {
    const debitAmt = Number(m.debit_amount || 0);
    const creditAmt = Number(m.credit_amount || 0);
    if (m.voucher_type === "Opening Balance" && debitAmt > 0) {
      fifoDebits.push({ date: m.entry_date, amount: debitAmt });
    } else if (m.voucher_type === "Receipt") {
      manualReceipts += creditAmt;
    } else if (m.voucher_type === "Credit Note") {
      manualCreditNotes += creditAmt;
    }

    raw.push({
      id: `manual-${m.id}`,
      source: "MANUAL_LEDGER",
      manualEntryId: m.id,
      date: m.entry_date,
      order: m.voucher_type === "Opening Balance" ? 0 : 4,
      voucherType: m.voucher_type,
      voucherRef: m.voucher_ref || (m.voucher_type === "Opening Balance" ? "OP-BAL-APR26" : "LEDGER"),
      narration: m.narration || m.voucher_type,
      paymentMode: m.payment_mode || "—",
      doctorName: "—",
      debit: debitAmt,
      credit: creditAmt,
      ageDays: m.voucher_type === "Opening Balance" && debitAmt > 0 ? daysBetween(m.entry_date, refDate) : undefined,
    });
  }

  const round2 = (v: number) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

  const isTallyMapped = partyTallyRows.length > 0;
  const tallyClosing = isTallyMapped
    ? round2(partyTallyRows.reduce((s, t) => s + Number(t.closing_balance || 0), 0))
    : null;
  const tallyCredit = isTallyMapped
    ? round2(partyTallyRows.reduce((s, t) => s + Number(t.credit_collected || 0), 0))
    : 0;
  const tallyCutoffDate = isTallyMapped
    ? partyTallyRows
        .map((t) => parsePeriodEndDateScore(t.period_label))
        .filter(Boolean)
        .sort()
        .pop() || "2026-12-23"
    : "";

  // Reconcile pre-cutoff statement running balance against official Tally closing balance
  if (isTallyMapped && tallyClosing !== null) {
    let preCutoffRunning = 0;
    for (const tx of raw) {
      if (tx.date <= tallyCutoffDate) {
        preCutoffRunning = round2(preCutoffRunning + tx.debit - tx.credit);
      }
    }
    const tallyReconcileDiff = round2(tallyClosing - preCutoffRunning);
    if (Math.abs(tallyReconcileDiff) > 0.01) {
      raw.push({
        id: `tally-adj-${targetKey}`,
        source: "MANUAL_LEDGER",
        date: tallyCutoffDate,
        order: 9,
        voucherType: "Tally Adjustment",
        voucherRef: "TALLY-BAL",
        narration: `Official Tally Receipts / Balance Reconciliation up to ${tallyCutoffDate}`,
        paymentMode: "Tally Sync",
        doctorName: "—",
        debit: tallyReconcileDiff > 0 ? tallyReconcileDiff : 0,
        credit: tallyReconcileDiff < 0 ? Math.abs(tallyReconcileDiff) : 0,
      });
    }
  }

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.voucherRef.localeCompare(b.voucherRef));

  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const entries: UnifiedLedgerEntry[] = raw.map((tx) => {
    totalDebit += tx.debit;
    totalCredit += tx.credit;
    running += tx.debit - tx.credit;
    return {
      id: tx.id,
      source: tx.source,
      manualEntryId: tx.manualEntryId,
      date: tx.date,
      voucherType: tx.voucherType,
      voucherRef: tx.voucherRef,
      narration: tx.narration,
      paymentMode: tx.paymentMode,
      doctorName: tx.doctorName,
      debit: tx.debit,
      credit: tx.credit,
      runningBalance: running,
      ageDays: tx.ageDays,
    };
  });

  let finalTotalDebit = round2(totalDebit);
  let finalTotalCredit = round2(totalCredit);
  let finalClosingBalance = round2(totalDebit - totalCredit);

  if (isTallyMapped && tallyClosing !== null) {
    const postCutoffInvoices = partyInvoices.filter((inv) => inv.invoice_date > tallyCutoffDate);
    const postCutoffNet = round2(
      postCutoffInvoices.reduce(
        (s, inv) => s + (Number(inv.net_total || 0) - Number(inv.paid_amount || 0)),
        0
      )
    );
    const postCutoffPaid = round2(
      postCutoffInvoices.reduce((s, inv) => s + Number(inv.paid_amount || 0), 0)
    );
    const postCutoffManualRows = partyManualRows.filter((m) => m.entry_date > tallyCutoffDate);
    const postCutoffManualDebit = round2(
      postCutoffManualRows.reduce((s, m) => s + Number(m.debit_amount || 0), 0)
    );
    const postCutoffManualCredit = round2(
      postCutoffManualRows.reduce((s, m) => s + Number(m.credit_amount || 0), 0)
    );

    finalClosingBalance = round2(tallyClosing + postCutoffNet + postCutoffManualDebit - postCutoffManualCredit);
    finalTotalCredit = round2(tallyCredit + postCutoffPaid + postCutoffManualCredit);
    finalTotalDebit = round2(finalClosingBalance + finalTotalCredit);
  }

  // FIFO Ageing allocation: apply total credits against chronological debits
  fifoDebits.sort((a, b) => a.date.localeCompare(b.date));
  let creditPool = finalTotalCredit;
  const ageing = { bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0 };
  for (const d of fifoDebits) {
    const absorbed = Math.min(d.amount, creditPool);
    creditPool = Math.max(0, creditPool - absorbed);
    const remaining = d.amount - absorbed;
    if (remaining > 0.01) {
      const age = daysBetween(d.date, refDate);
      if (age <= 30) ageing.bucket0_30 += remaining;
      else if (age <= 60) ageing.bucket31_60 += remaining;
      else if (age <= 90) ageing.bucket61_90 += remaining;
      else ageing.bucket90Plus += remaining;
    }
  }

  const inferredDivision =
    dirEntry?.division ||
    (partyInvoices.length > 0 ? partyInvoices[0].division : partyTallyRows[0]?.zone_group || "Unassigned");

  const summary: UnifiedPartySummary = {
    partyKey: targetKey,
    partyName: canonicalName,
    partyType: dirEntry?.party_type || "Direct CRM Institute",
    division: inferredDivision,
    zone: dirEntry?.zone || partyTallyRows[0]?.zone_group || "—",
    region: dirEntry?.region || "—",
    pocName: dirEntry?.poc_name || "—",
    pocPhone: dirEntry?.poc_phone || "—",
    creditDays: dirEntry?.credit_days ?? 30,
    isDirectoryMapped: Boolean(dirEntry),
    openingBalance,
    invoiceCount: partyInvoices.length,
    unitsSold,
    billedBase,
    billedNet,
    crNote,
    invoicePaid,
    manualReceipts,
    manualCreditNotes,
    totalDebit: finalTotalDebit,
    totalCredit: finalTotalCredit,
    netClosingBalance: finalClosingBalance,
    tallyClosingBalance: tallyClosing,
    ageing,
  };

  return { summary, directoryEntry: dirEntry, entries, partyInvoices };
}

export function computeUnifiedPartySummaries(sources: UnifiedLedgerSources): UnifiedPartySummary[] {
  const dedupedSources: UnifiedLedgerSources = {
    ...sources,
    tallyLedgers: deduplicateLatestTallyLedgers(sources.tallyLedgers ?? []),
  };
  const partyNamesByKey = new Map<string, string>();
  for (const d of dedupedSources.distributorDirectory ?? []) {
    const k = normPartyKey(d.party_name);
    if (k && !partyNamesByKey.has(k)) partyNamesByKey.set(k, d.party_name);
  }
  for (const inv of dedupedSources.invoices) {
    const canonical = resolveCanonicalCrmInstituteName(inv.institute_name);
    const k = normPartyKey(canonical);
    if (k && !partyNamesByKey.has(k)) partyNamesByKey.set(k, canonical);
  }
  for (const m of dedupedSources.partyLedgerEntries ?? []) {
    const k = normPartyKey(m.party_name);
    if (k && !partyNamesByKey.has(k)) partyNamesByKey.set(k, m.party_name);
  }
  for (const t of dedupedSources.tallyLedgers ?? []) {
    const name = t.crm_institute_name || "";
    const k = normPartyKey(name);
    if (k && !partyNamesByKey.has(k)) partyNamesByKey.set(k, name);
  }

  return Array.from(partyNamesByKey.values())
    .map((name) => buildUnifiedPartyLedger(name, dedupedSources).summary)
    .sort((a, b) => Math.max(b.totalDebit, b.netClosingBalance) - Math.max(a.totalDebit, a.netClosingBalance));
}

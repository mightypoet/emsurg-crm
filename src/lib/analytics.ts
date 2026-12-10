import { daysBetween, DIVISIONS, FY_MONTHS } from "./format";
import { DivisionName, InvoiceRecord, MonthlyMetric } from "./types";

export interface ExecutiveSummary {
  billed: number;
  collected: number;
  due: number;
  baseAmount: number;
  crNote: number;
  efficiency: number;
  invoiceCount: number;
  unitsSold: number;
  monthly: MonthlyMetric[];
  divisions: {
    division: DivisionName;
    billed: number;
    collected: number;
    due: number;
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
      efficiency: 0,
    });
  }

  const divMap = new Map<
    DivisionName,
    { billed: number; collected: number; due: number; invoiceCount: number; unitsSold: number }
  >();
  for (const d of DIVISIONS) {
    divMap.set(d, { billed: 0, collected: 0, due: 0, invoiceCount: 0, unitsSold: 0 });
  }

  let billed = 0;
  let collected = 0;
  let due = 0;
  let baseAmount = 0;
  let crNote = 0;
  let unitsSold = 0;

  for (const inv of invoices) {
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
    billed += inv.net_total;
    collected += inv.paid_amount;
    due += inv.pending_due;
    baseAmount += inv.base_amount;
    crNote += inv.cr_note;
    unitsSold += qty;

    const mEntry = byMonth.get(inv.month_key);
    if (mEntry) {
      mEntry.invoiceCount += 1;
      mEntry.unitsSold += qty;
      mEntry.baseAmount += inv.base_amount;
      mEntry.crNote += inv.cr_note;
      mEntry.billed += inv.net_total;
      mEntry.collected += inv.paid_amount;
      mEntry.due += inv.pending_due;
    }

    const dEntry = divMap.get(inv.division);
    if (dEntry) {
      dEntry.invoiceCount += 1;
      dEntry.unitsSold += qty;
      dEntry.billed += inv.net_total;
      dEntry.collected += inv.paid_amount;
      dEntry.due += inv.pending_due;
    }
  }

  const monthly = Array.from(byMonth.values()).map((m) => ({
    ...m,
    efficiency: m.billed > 0 ? (m.collected / m.billed) * 100 : 0,
  }));

  const divisions = DIVISIONS.map((d) => {
    const entry = divMap.get(d)!;
    return {
      division: d,
      ...entry,
      efficiency: entry.billed > 0 ? (entry.collected / entry.billed) * 100 : 0,
      sharePercent: billed > 0 ? (entry.billed / billed) * 100 : 0,
    };
  });

  return {
    billed,
    collected,
    due,
    baseAmount,
    crNote,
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
      casesCount: number;
      unitsSold: number;
      caseCounts: Map<string, number>;
      instCounts: Map<string, number>;
      months: Map<string, { cases: number; qty: number; billed: number }>;
    }
  >();

  for (const inv of filtered) {
    const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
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
    .sort((a, b) => b.billed - a.billed)
    .slice(0, 20);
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

export function computeProductAnalytics(invoices: InvoiceRecord[]): ProductAnalyticsResult {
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
    if (!caseMap.has(inv.case_type_id)) {
      caseMap.set(inv.case_type_id, {
        caseTypeId: inv.case_type_id,
        caseTypeName: inv.case_type_name,
        casesCount: 0,
        unitsSold: 0,
        billed: 0,
        collected: 0,
        due: 0,
      });
    }
    const cRec = caseMap.get(inv.case_type_id)!;
    cRec.casesCount += 1;
    cRec.unitsSold += invQty;
    cRec.billed += inv.net_total;
    cRec.collected += inv.paid_amount;
    cRec.due += inv.pending_due;

    for (const it of inv.items) {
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

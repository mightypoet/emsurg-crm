import { deriveFinancialMonth } from "./format";
import {
  buildConfigResolver,
  canonicalizeName,
  inferDivision,
  inferDivisionFromItems,
  normalizePaymentMode,
  ResolverCategory,
  resolveNameWithConfig,
  stripKey,
} from "./normalize";
import { listConfigAliases } from "./queries";
import {
  defaultDateFromSheetName,
  formatScopedInvoiceNo,
  isMonthlySheetName,
  parseExcelDate,
  parseNum,
} from "./rawSheetExtractor";
import { supabase } from "./supabase";
import { ConfigCategory, DivisionName, DoctorPayoutStatus, PaymentMode } from "./types";

export interface ParsedSheetItem {
  product_name: string;
  manufacturer: string;
  qty: number;
  amount: number;
}

export interface ParsedSheetInvoice {
  invoice_no: string;
  invoice_date: string;
  financial_month: string;
  division: DivisionName;
  institute_name: string;
  doctor_name: string;
  case_type: string;
  sales_rep: string;
  base_amount: number;
  cr_note: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  pay_invoice_ref: string;
  doctor_payout: number;
  doctor_payout_status: DoctorPayoutStatus;
  items: ParsedSheetItem[];
}

function round2(val: number): number {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function deriveSheetFinancialMonth(monthTab: string, invoiceDate: string): string {
  const cleanTab = String(monthTab ?? "").trim();
  if (cleanTab && isMonthlySheetName(cleanTab)) {
    return deriveFinancialMonth(defaultDateFromSheetName(cleanTab)).financialMonth;
  }
  return deriveFinancialMonth(invoiceDate).financialMonth;
}

function cleanOptionalCell(val: unknown): string {
  const t = String(val ?? "").trim();
  if (!t) return "";
  const lower = t.toLowerCase();
  if (lower === "-" || lower === "--" || lower === "na" || lower === "n/a" || lower === "nil" || lower === "none") {
    return "";
  }
  return t;
}

function recomputeInvoiceTotals(inv: ParsedSheetInvoice): void {
  const base = round2(inv.items.reduce((s, it) => s + Number(it.amount || 0), 0));
  const cr = round2(inv.cr_note);
  const total = round2(base - cr);
  const paid = round2(inv.paid_amount);
  const due = round2(total - paid);
  inv.base_amount = base;
  inv.cr_note = cr;
  inv.total_amount = total;
  inv.paid_amount = paid;
  inv.due_amount = due;
}

/**
 * Google Apps Script `JSON.stringify` serializes Sheet Date objects as UTC ISO timestamps
 * (e.g. "2026-04-05T18:30:00.000Z" for Apr 6 midnight IST). Convert timestamp strings to
 * Asia/Kolkata calendar dates while preserving plain YYYY-MM-DD strings verbatim.
 */
export function parseSheetDateCell(val: unknown): string {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (trimmed.includes("T") || /\bGMT\b|\bUTC\b|IST/i.test(trimmed)) {
      const dt = new Date(trimmed);
      if (!Number.isNaN(dt.getTime())) {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(dt);
      }
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(val);
  }
  return parseExcelDate(val);
}

function isHeaderRow(row: unknown[]): boolean {
  const c0 = String(row[0] ?? "").trim().toLowerCase();
  const c1 = String(row[1] ?? "").trim().toLowerCase();
  const c2 = String(row[2] ?? "").trim().toLowerCase();
  const c3 = String(row[3] ?? "").trim().toLowerCase();
  const c4 = String(row[4] ?? "").trim().toLowerCase();

  if (
    (c1 === "product" || c1 === "product name") &&
    (c4.includes("invoice") || c3 === "qty" || c2.includes("institute"))
  ) {
    return true;
  }
  if ((c0 === "date" || c0 === "invoice date") && c1.includes("product")) {
    return true;
  }
  return false;
}

function isSummaryFooterRow(row: unknown[]): boolean {
  const c0 = String(row[0] ?? "").trim().toLowerCase();
  const c1 = String(row[1] ?? "").trim().toLowerCase();
  const c2 = String(row[2] ?? "").trim().toLowerCase();
  const c4 = String(row[4] ?? "").trim();

  if (c4) return false;
  if (/^(total|grand\s*total|sub\s*total|total\s*amount)$/i.test(c1)) return true;
  if (!c1 && (/^(total|grand\s*total)$/i.test(c0) || /^(total|grand\s*total)$/i.test(c2))) return true;
  return false;
}

/**
 * Parses 19-column DAILY SALES 2026-2027 rows into grouped parent invoices:
 * [0:Date, 1:Product, 2:Institute, 3:QTY, 4:Invoice No, 5:Amount, 6:Cr Note,
 *  7:Total Amount, 8:PAID, 9:DUE, 10:Mode, 11:Manufacturer, 12:Dr Name,
 *  13:Dr Payout Amount, 14:Payout Name, 15:Case Type, 16:Pay Date,
 *  17:Pay Invoice No, 18:Sales Person]
 */
export function parseGoogleSheetRows(monthTab: string, rows: unknown[][]): ParsedSheetInvoice[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const groups: ParsedSheetInvoice[] = [];
  const byInvNo = new Map<string, ParsedSheetInvoice>();
  let activeParent: ParsedSheetInvoice | null = null;

  let lastDate = defaultDateFromSheetName(monthTab || "");
  let lastInstitute = "Apollo Hospital";
  let lastSalesRep = "Rahul Sen";

  for (const row of rows) {
    if (!Array.isArray(row) || row.every((c) => String(c ?? "").trim() === "")) continue;
    if (isHeaderRow(row) || isSummaryFooterRow(row)) {
      activeParent = null;
      continue;
    }

    const prodRaw = String(row[1] ?? "").trim();
    const invNoRaw = String(row[4] ?? "").trim();
    const parsedDate = parseSheetDateCell(row[0]);
    const scopedInvNo = formatScopedInvoiceNo(invNoRaw, monthTab, parsedDate || lastDate);
    const instRaw = String(row[2] ?? "").trim();
    const qtyRaw = parseNum(row[3]);
    const rawAmount = parseNum(row[5]);
    const rawCrNote = round2(parseNum(row[6]));
    const rawTotal = parseNum(row[7]);
    const hasTotalCell = row[7] !== "" && row[7] !== null && row[7] !== undefined;
    const rawPaid = round2(parseNum(row[8]));
    const hasPaidCell = row[8] !== "" && row[8] !== null && row[8] !== undefined;
    const rawDueCell = row[9];
    const hasDueCell = rawDueCell !== "" && rawDueCell !== null && rawDueCell !== undefined;
    const payModeRaw = String(row[10] ?? "").trim();
    const mfrRaw = cleanOptionalCell(row[11]);
    const docRaw = cleanOptionalCell(row[12]);
    const rawPayout = Math.max(0, round2(parseNum(row[13])));
    const payoutNameRaw = String(row[14] ?? "").trim();
    const caseRaw = cleanOptionalCell(row[15]);
    const payDate = parseSheetDateCell(row[16]);
    const payInvRef = String(row[17] ?? "").trim();
    const repRaw = String(row[18] ?? "").trim();

    // Skip stray KPI/banner rows above the table header that lack invoice, date, and numeric fields
    if (!activeParent && !invNoRaw && !parsedDate && rawAmount === 0 && rawTotal === 0 && qtyRaw === 0) {
      continue;
    }

    const canonMfr = mfrRaw ? canonicalizeName("manufacturer", mfrRaw) : "";
    const qty = Math.max(1, qtyRaw || 1);
    const lineAmount = round2(rawAmount !== 0 ? rawAmount : rawTotal !== 0 ? rawTotal + rawCrNote : 0);
    const derivedPaid = hasPaidCell
      ? rawPaid
      : hasDueCell && (hasTotalCell || rawAmount !== 0)
      ? round2((hasTotalCell ? rawTotal : round2(rawAmount - rawCrNote)) - parseNum(rawDueCell))
      : 0;

    const payoutStatusFromRow: DoctorPayoutStatus =
      payoutNameRaw.toLowerCase() === "paid"
        ? "paid"
        : rawPayout > 0
        ? "pending"
        : "na";

    // Handle blank Product rows: if it's a continuation row with financial data, merge into activeParent
    if (!prodRaw) {
      if (!invNoRaw && activeParent && (lineAmount > 0 || rawCrNote > 0 || derivedPaid > 0 || rawPayout > 0)) {
        if (lineAmount > 0) {
          activeParent.items.push({
            product_name: activeParent.items[0]?.product_name || "Additional Item",
            manufacturer: canonMfr || activeParent.items[0]?.manufacturer || "",
            qty,
            amount: lineAmount,
          });
        }
        if (rawCrNote !== 0) activeParent.cr_note = round2(activeParent.cr_note + rawCrNote);
        if (derivedPaid !== 0) activeParent.paid_amount = round2(activeParent.paid_amount + derivedPaid);
        if (rawPayout > 0) {
          activeParent.doctor_payout = round2(activeParent.doctor_payout + rawPayout);
          if (payoutStatusFromRow === "paid") {
            activeParent.doctor_payout_status = "paid";
          } else if (activeParent.doctor_payout_status === "na") {
            activeParent.doctor_payout_status = "pending";
          }
        }
        if (payModeRaw && activeParent.payment_mode === "Credit") {
          activeParent.payment_mode = normalizePaymentMode(payModeRaw);
        }
        if (payDate && !activeParent.payment_date) {
          activeParent.payment_date = payDate;
        }
        if (payInvRef && !activeParent.pay_invoice_ref) {
          activeParent.pay_invoice_ref = payInvRef;
        }
        recomputeInvoiceTotals(activeParent);
      }
      continue;
    }

    const canonProduct = canonicalizeName("product", prodRaw);

    // 1. Continuation row (blank Invoice No) attaches to previous parent invoice & ADDS all amounts
    if (!invNoRaw && activeParent) {
      activeParent.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote !== 0) activeParent.cr_note = round2(activeParent.cr_note + rawCrNote);
      if (derivedPaid !== 0) activeParent.paid_amount = round2(activeParent.paid_amount + derivedPaid);
      if (payModeRaw && activeParent.payment_mode === "Credit") {
        activeParent.payment_mode = normalizePaymentMode(payModeRaw);
      }
      if (payDate && !activeParent.payment_date) {
        activeParent.payment_date = payDate;
      }
      if (payInvRef && !activeParent.pay_invoice_ref) {
        activeParent.pay_invoice_ref = payInvRef;
      }
      if (rawPayout > 0) {
        activeParent.doctor_payout = round2(activeParent.doctor_payout + rawPayout);
        if (payoutStatusFromRow === "paid") {
          activeParent.doctor_payout_status = "paid";
        } else if (activeParent.doctor_payout_status === "na") {
          activeParent.doctor_payout_status = "pending";
        }
      }
      activeParent.division = inferDivisionFromItems(activeParent.items, {
        caseType: activeParent.case_type,
        fallback: "Arthroscopy",
      });
      recomputeInvoiceTotals(activeParent);
      continue;
    }

    // 2. Duplicate Invoice No within the same sheet payload merges into its existing parent
    if (scopedInvNo && byInvNo.has(scopedInvNo.toLowerCase())) {
      const target = byInvNo.get(scopedInvNo.toLowerCase())!;
      target.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote !== 0) target.cr_note = round2(target.cr_note + rawCrNote);
      if (derivedPaid !== 0) target.paid_amount = round2(target.paid_amount + derivedPaid);
      if (payModeRaw && target.payment_mode === "Credit") {
        target.payment_mode = normalizePaymentMode(payModeRaw);
      }
      if (payDate && !target.payment_date) {
        target.payment_date = payDate;
      }
      if (payInvRef && !target.pay_invoice_ref) {
        target.pay_invoice_ref = payInvRef;
      }
      if (rawPayout > 0) {
        target.doctor_payout = round2(target.doctor_payout + rawPayout);
        if (payoutStatusFromRow === "paid") {
          target.doctor_payout_status = "paid";
        } else if (target.doctor_payout_status === "na") {
          target.doctor_payout_status = "pending";
        }
      }
      target.division = inferDivisionFromItems(target.items, {
        caseType: target.case_type,
        fallback: "Arthroscopy",
      });
      recomputeInvoiceTotals(target);
      activeParent = target;
      continue;
    }

    // 3. New parent invoice: NEVER forward-fill Dr Name or Case Type from previous invoices
    const invoiceDate = parsedDate || lastDate;
    const instituteName = canonicalizeName("institute", instRaw || lastInstitute);
    const doctorName = docRaw ? canonicalizeName("doctor", docRaw) : "";
    const caseType = caseRaw ? canonicalizeName("case_type", caseRaw) : "";
    const salesRep = canonicalizeName("sales_rep", repRaw || lastSalesRep);

    lastDate = invoiceDate;
    lastInstitute = instituteName;
    lastSalesRep = salesRep;

    const financialMonth = deriveSheetFinancialMonth(monthTab, invoiceDate);
    const division = inferDivision({
      manufacturer: canonMfr,
      product: canonProduct,
      caseType,
      fallback: "Arthroscopy",
    });

    const finalInvNo =
      scopedInvNo || `UNNUMBERED-${(monthTab || "SHEET").replace(/\s+/g, "")}-${groups.length + 1}`;

    const totalAmt = round2(lineAmount - rawCrNote);
    const grp: ParsedSheetInvoice = {
      invoice_no: finalInvNo,
      invoice_date: invoiceDate,
      financial_month: financialMonth,
      division,
      institute_name: instituteName,
      doctor_name: doctorName,
      case_type: caseType,
      sales_rep: salesRep,
      base_amount: lineAmount,
      cr_note: rawCrNote,
      total_amount: totalAmt,
      paid_amount: derivedPaid,
      due_amount: round2(totalAmt - derivedPaid),
      payment_mode: normalizePaymentMode(payModeRaw),
      payment_date: payDate || (derivedPaid > 0 ? invoiceDate : null),
      pay_invoice_ref: payInvRef,
      doctor_payout: rawPayout,
      doctor_payout_status: payoutStatusFromRow,
      items: [
        {
          product_name: canonProduct,
          manufacturer: canonMfr,
          qty,
          amount: lineAmount,
        },
      ],
    };
    recomputeInvoiceTotals(grp);

    groups.push(grp);
    byInvNo.set(finalInvNo.toLowerCase(), grp);
    activeParent = grp;
  }

  return groups;
}

interface ExistingInvoiceSnapshot {
  id: string;
  invoice_no: string;
  invoice_date: string;
  paid_amount: number | string;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout_status: DoctorPayoutStatus | null;
}

export async function syncGoogleSheetToCrm(
  monthTab: string,
  rows: unknown[][]
): Promise<{ syncedInvoices: number; syncedItems: number }> {
  const parsedInvoices = parseGoogleSheetRows(monthTab, rows);
  if (parsedInvoices.length === 0) {
    return { syncedInvoices: 0, syncedItems: 0 };
  }

  // Load config items, aliases, existing invoices, and Tally-reconciled payment markers in parallel
  const [cfgRes, aliasList, existingInvRows, tallyReconciledIds] = await Promise.all([
    supabase.from("config_items").select("category, name, normalized_name, is_archived").range(0, 4999),
    listConfigAliases(),
    (async () => {
      const all: ExistingInvoiceSnapshot[] = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data, error } = await supabase
          .from("invoices")
          .select(
            "id, invoice_no, invoice_date, paid_amount, payment_mode, payment_date, doctor_payout_status"
          )
          .range(from, from + step - 1);
        if (error) throw new Error(error.message);
        const page = (data ?? []) as ExistingInvoiceSnapshot[];
        all.push(...page);
        if (page.length < step) break;
        from += step;
      }
      return all;
    })(),
    (async () => {
      const ids = new Set<string>();
      let from = 0;
      const step = 1000;
      while (true) {
        const { data, error } = await supabase
          .from("invoice_payments")
          .select("invoice_id")
          .ilike("notes", "%[TALLY_RECONCILED]%")
          .range(from, from + step - 1);
        if (error) throw new Error(error.message);
        const page = data ?? [];
        for (const p of page) {
          if (p.invoice_id) ids.add(p.invoice_id);
        }
        if (page.length < step) break;
        from += step;
      }
      return ids;
    })(),
  ]);

  if (cfgRes.error) throw new Error(cfgRes.error.message);

  // Config & spelling alias resolution
  const resolver = buildConfigResolver(
    (cfgRes.data ?? []).map((c) => ({
      category: c.category as ConfigCategory,
      name: c.name,
      is_archived: Boolean(c.is_archived),
    })),
    aliasList
  );

  const existingCfgMap = new Map<string, string>();
  const existingStrippedMap = new Map<string, string>();
  for (const c of cfgRes.data ?? []) {
    existingCfgMap.set(`${c.category}::${String(c.normalized_name || c.name).toLowerCase()}`, c.name);
    const sk = stripKey(c.name);
    if (sk && !existingStrippedMap.has(`${c.category}::${sk}`)) {
      existingStrippedMap.set(`${c.category}::${sk}`, c.name);
    }
  }
  for (const al of aliasList) {
    existingCfgMap.set(`${al.category}::${al.raw_name.trim().toLowerCase()}`, al.canonical_name);
    const sk = stripKey(al.raw_name);
    if (sk) existingStrippedMap.set(`${al.category}::${sk}`, al.canonical_name);
  }

  const resolverCats = new Set<string>(["institute", "doctor", "manufacturer", "case_type"]);
  const newConfigBatch: { category: ConfigCategory; name: string; is_archived: boolean }[] = [];

  const resolveOrCreateConfig = (category: ConfigCategory, rawName: string): string => {
    const trimmed = rawName.trim().replace(/\s+/g, " ");
    if (!trimmed) return "";

    if (resolverCats.has(category)) {
      const resolved = resolveNameWithConfig(category as ResolverCategory, trimmed, resolver);
      if (resolved.matched) return resolved.value;
    }

    const canon = canonicalizeName(category, trimmed);
    if (!canon) return "";
    const key = `${category}::${canon.toLowerCase()}`;
    const foundExact = existingCfgMap.get(key);
    if (foundExact) return foundExact;

    const sk = stripKey(canon);
    if (sk) {
      const foundStripped = existingStrippedMap.get(`${category}::${sk}`);
      if (foundStripped) return foundStripped;
    }

    existingCfgMap.set(key, canon);
    if (sk) existingStrippedMap.set(`${category}::${sk}`, canon);
    newConfigBatch.push({ category, name: canon, is_archived: false });
    return canon;
  };

  const normalizedInvoices: ParsedSheetInvoice[] = parsedInvoices.map((inv) => {
    const instituteName = resolveOrCreateConfig("institute", inv.institute_name);
    const doctorName = resolveOrCreateConfig("doctor", inv.doctor_name);
    const caseType = resolveOrCreateConfig("case_type", inv.case_type);
    const salesRep = resolveOrCreateConfig("sales_rep", inv.sales_rep);
    const items = inv.items.map((it) => ({
      product_name: resolveOrCreateConfig("product", it.product_name),
      manufacturer: resolveOrCreateConfig("manufacturer", it.manufacturer),
      qty: Math.max(1, Number(it.qty || 1)),
      amount: Math.max(0, Number(it.amount || 0)),
    }));
    const division = inferDivisionFromItems(items, {
      caseType,
      fallback: inv.division || "Arthroscopy",
    });

    const nextInv: ParsedSheetInvoice = {
      ...inv,
      institute_name: instituteName,
      doctor_name: doctorName,
      case_type: caseType,
      sales_rep: salesRep,
      division,
      items,
    };
    recomputeInvoiceTotals(nextInv);
    return nextInv;
  });

  if (newConfigBatch.length > 0) {
    await supabase.from("config_items").insert(newConfigBatch);
  }

  const existingByInvNo = new Map<string, ExistingInvoiceSnapshot>();
  for (const inv of existingInvRows) {
    existingByInvNo.set(String(inv.invoice_no).trim().toLowerCase(), inv);
  }

  interface UpsertRow {
    invoice_no: string;
    invoice_date: string;
    financial_month: string;
    division: DivisionName;
    institute_name: string;
    doctor_name: string;
    case_type: string;
    sales_rep: string;
    base_amount: number;
    cr_note: number;
    paid_amount: number;
    payment_mode: PaymentMode;
    payment_date: string | null;
    doctor_payout: number;
    doctor_payout_status: DoctorPayoutStatus;
  }

  const upsertRows: UpsertRow[] = [];
  const existingIdsToClearItems: string[] = [];
  const existingIdsToClearPayments: string[] = [];
  const preservedPaymentInvoiceIds = new Set<string>();
  const itemsByInvNo = new Map<string, ParsedSheetItem[]>();
  const paymentMetaByInvNo = new Map<
    string,
    { paid_amount: number; payment_date: string; payment_mode: PaymentMode; ref: string }
  >();

  for (const inv of normalizedInvoices) {
    const invKey = inv.invoice_no.trim().toLowerCase();
    const financialMonth = inv.financial_month || deriveSheetFinancialMonth(monthTab, inv.invoice_date);
    const baseAmount = round2(inv.items.reduce((s, it) => s + Number(it.amount || 0), 0));
    const crNote = round2(inv.cr_note);
    const sheetPaid = round2(inv.paid_amount);
    let paidAmount = sheetPaid;
    let paymentMode: PaymentMode = inv.payment_mode;
    let paymentDate: string | null =
      paidAmount > 0 ? inv.payment_date || inv.invoice_date : inv.payment_date || null;
    const doctorPayout = Math.max(0, round2(inv.doctor_payout));

    const existing = existingByInvNo.get(invKey);
    const doctorPayoutStatus: DoctorPayoutStatus =
      inv.doctor_payout_status === "paid" || (doctorPayout > 0 && existing?.doctor_payout_status === "paid")
        ? "paid"
        : doctorPayout > 0
        ? "pending"
        : "na";

    let preserveExistingPayments = false;
    if (existing) {
      existingIdsToClearItems.push(existing.id);

      const existingReconciled =
        Boolean((existing as { tally_reconciled?: boolean }).tally_reconciled) ||
        existing.payment_mode === "Tally Reconciled" ||
        tallyReconciledIds.has(existing.id);
      const isOnOrBeforeCutoff = (existing.invoice_date || inv.invoice_date) <= "2026-12-23";
      const existingPaid = round2(Number(existing.paid_amount || 0));

      // Protect Tally-settled & pre-cutoff invoices from blank/lower PAID cells in Google Sheets
      if (existingReconciled || isOnOrBeforeCutoff) {
        paidAmount = Math.max(existingPaid, sheetPaid);
        if (existingPaid >= sheetPaid && existingPaid > 0) {
          paymentMode = existing.payment_mode || paymentMode;
          paymentDate = existing.payment_date ?? paymentDate;
          if (existingReconciled) {
            preserveExistingPayments = true;
            preservedPaymentInvoiceIds.add(existing.id);
          }
        }
      }

      if (!preserveExistingPayments) {
        existingIdsToClearPayments.push(existing.id);
      }
    }

    upsertRows.push({
      invoice_no: existing ? existing.invoice_no : inv.invoice_no,
      invoice_date: inv.invoice_date,
      financial_month: financialMonth,
      division: inv.division,
      institute_name: inv.institute_name,
      doctor_name: inv.doctor_name,
      case_type: inv.case_type,
      sales_rep: inv.sales_rep,
      base_amount: baseAmount,
      cr_note: crNote,
      paid_amount: paidAmount,
      payment_mode: paymentMode,
      payment_date: paymentDate,
      doctor_payout: doctorPayout,
      doctor_payout_status: doctorPayoutStatus,
    });

    itemsByInvNo.set(invKey, inv.items);
    paymentMetaByInvNo.set(invKey, {
      paid_amount: paidAmount,
      payment_date: paymentDate || inv.invoice_date,
      payment_mode: paymentMode,
      ref: inv.pay_invoice_ref,
    });
  }

  const savedIdByInvKey = new Map<string, string>();

  // Bulk upsert all invoices cleanly with onConflict: "invoice_no" (zero duplicates, zero clamping)
  for (let i = 0; i < upsertRows.length; i += 200) {
    const slice = upsertRows.slice(i, i + 200);
    const { data, error } = await supabase
      .from("invoices")
      .upsert(slice, { onConflict: "invoice_no" })
      .select("id, invoice_no");
    if (error) throw new Error(`Bulk invoice upsert failed: ${error.message}`);
    for (const r of data ?? []) {
      savedIdByInvKey.set(String(r.invoice_no).trim().toLowerCase(), r.id);
    }
  }

  // Replace invoice_items for all upserted invoices, and replace invoice_payments unless preserved
  const itemIdsToClear = Array.from(new Set([...existingIdsToClearItems, ...savedIdByInvKey.values()]));
  for (let i = 0; i < itemIdsToClear.length; i += 150) {
    const slice = itemIdsToClear.slice(i, i + 150);
    const { error } = await supabase.from("invoice_items").delete().in("invoice_id", slice);
    if (error) throw new Error(`Failed clearing old invoice_items: ${error.message}`);
  }

  const payIdsToClear = Array.from(
    new Set(
      [...existingIdsToClearPayments, ...savedIdByInvKey.values()].filter(
        (id) => !preservedPaymentInvoiceIds.has(id)
      )
    )
  );
  for (let i = 0; i < payIdsToClear.length; i += 150) {
    const slice = payIdsToClear.slice(i, i + 150);
    const { error } = await supabase.from("invoice_payments").delete().in("invoice_id", slice);
    if (error) throw new Error(`Failed clearing old invoice_payments: ${error.message}`);
  }

  // Bulk insert all new invoice_items & invoice_payments
  const itemPayloads: {
    invoice_id: string;
    product_name: string;
    manufacturer: string;
    qty: number;
    amount: number;
  }[] = [];

  const paymentPayloads: {
    invoice_id: string;
    payment_date: string;
    amount: number;
    payment_mode: PaymentMode;
    notes: string;
  }[] = [];

  for (const [invKey, invoiceId] of savedIdByInvKey.entries()) {
    const items = itemsByInvNo.get(invKey) ?? [];
    for (const it of items) {
      itemPayloads.push({
        invoice_id: invoiceId,
        product_name: it.product_name,
        manufacturer: it.manufacturer,
        qty: it.qty,
        amount: it.amount,
      });
    }

    const payMeta = paymentMetaByInvNo.get(invKey);
    if (payMeta && payMeta.paid_amount > 0 && !preservedPaymentInvoiceIds.has(invoiceId)) {
      paymentPayloads.push({
        invoice_id: invoiceId,
        payment_date: payMeta.payment_date,
        amount: payMeta.paid_amount,
        payment_mode: payMeta.payment_mode,
        notes: payMeta.ref
          ? `Synced from Google Sheet (${monthTab || "Sheet"}) • Ref: ${payMeta.ref}`
          : `Synced from Google Sheet (${monthTab || "Sheet"})`,
      });
    }
  }

  for (let i = 0; i < itemPayloads.length; i += 500) {
    const slice = itemPayloads.slice(i, i + 500);
    const { error } = await supabase.from("invoice_items").insert(slice);
    if (error) throw new Error(`Bulk invoice_items insert failed: ${error.message}`);
  }

  for (let i = 0; i < paymentPayloads.length; i += 500) {
    const slice = paymentPayloads.slice(i, i + 500);
    const { error } = await supabase.from("invoice_payments").insert(slice);
    if (error) throw new Error(`Bulk invoice_payments insert failed: ${error.message}`);
  }

  return {
    syncedInvoices: upsertRows.length,
    syncedItems: itemPayloads.length,
  };
}

export const syncActiveTabToCRM = syncGoogleSheetToCrm;

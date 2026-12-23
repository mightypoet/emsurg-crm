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
import { defaultDateFromSheetName, parseExcelDate, parseNum } from "./rawSheetExtractor";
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
  cr_note: number;
  paid_amount: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  pay_invoice_ref: string;
  doctor_payout: number;
  doctor_payout_status: DoctorPayoutStatus;
  items: ParsedSheetItem[];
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

function isHeaderOrSummaryRow(row: unknown[]): boolean {
  const c0 = String(row[0] ?? "").trim().toLowerCase();
  const c1 = String(row[1] ?? "").trim().toLowerCase();
  const c2 = String(row[2] ?? "").trim().toLowerCase();
  const c3 = String(row[3] ?? "").trim().toLowerCase();
  const c4 = String(row[4] ?? "").trim().toLowerCase();

  if ((c1 === "product" || c1 === "product name") && (c4.includes("invoice") || c3 === "qty" || c2.includes("institute"))) {
    return true;
  }
  if ((c0 === "date" || c0 === "invoice date") && c1.includes("product")) {
    return true;
  }
  if (!c1 || /^(total|grand\s*total|sub\s*total|total\s*amount)$/i.test(c1)) {
    return true;
  }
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
    if (isHeaderOrSummaryRow(row)) {
      activeParent = null;
      continue;
    }

    const prodRaw = String(row[1] ?? "").trim();
    const invNoRaw = String(row[4] ?? "").trim();
    const parsedDate = parseSheetDateCell(row[0]);
    const instRaw = String(row[2] ?? "").trim();
    const qtyRaw = parseNum(row[3]);
    const rawAmount = parseNum(row[5]);
    const rawCrNote = Math.max(0, parseNum(row[6]));
    const rawTotal = parseNum(row[7]);
    const rawPaid = Math.max(0, parseNum(row[8]));
    const rawDueCell = row[9];
    const hasDueCell = rawDueCell !== "" && rawDueCell !== null && rawDueCell !== undefined;
    const payModeRaw = String(row[10] ?? "").trim();
    const mfrRaw = cleanOptionalCell(row[11]);
    const docRaw = cleanOptionalCell(row[12]);
    const rawPayout = Math.max(0, parseNum(row[13]));
    const payoutNameRaw = String(row[14] ?? "").trim();
    const caseRaw = cleanOptionalCell(row[15]);
    const payDate = parseSheetDateCell(row[16]);
    const payInvRef = String(row[17] ?? "").trim();
    const repRaw = String(row[18] ?? "").trim();

    // Skip stray KPI/banner rows above the table header that lack invoice, date, and numeric fields
    if (!activeParent && !invNoRaw && !parsedDate && rawAmount === 0 && rawTotal === 0 && qtyRaw === 0) {
      continue;
    }

    const canonProduct = canonicalizeName("product", prodRaw);
    const canonMfr = mfrRaw ? canonicalizeName("manufacturer", mfrRaw) : "";
    const qty = Math.max(1, qtyRaw || 1);
    const lineAmount = rawAmount > 0 ? rawAmount : rawTotal > 0 ? rawTotal + rawCrNote : 0;
    const derivedPaid =
      rawPaid > 0
        ? rawPaid
        : rawTotal > 0 && hasDueCell
        ? Math.max(0, rawTotal - parseNum(rawDueCell))
        : 0;

    const payoutStatusFromRow: DoctorPayoutStatus =
      payoutNameRaw.toLowerCase() === "paid"
        ? "paid"
        : rawPayout > 0
        ? "pending"
        : "na";

    // 1. Continuation row (blank Invoice No) attaches to previous parent invoice
    if (!invNoRaw && activeParent) {
      activeParent.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote > 0) activeParent.cr_note += rawCrNote;
      if (derivedPaid > 0) activeParent.paid_amount += derivedPaid;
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
        activeParent.doctor_payout += rawPayout;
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
      continue;
    }

    // 2. Duplicate Invoice No within the same sheet payload merges into its existing parent
    if (invNoRaw && byInvNo.has(invNoRaw.toLowerCase())) {
      const target = byInvNo.get(invNoRaw.toLowerCase())!;
      target.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote > 0) target.cr_note += rawCrNote;
      if (derivedPaid > 0) target.paid_amount += derivedPaid;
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
        target.doctor_payout += rawPayout;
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

    const { financialMonth } = deriveFinancialMonth(invoiceDate);
    const division = inferDivision({
      manufacturer: canonMfr,
      product: canonProduct,
      caseType,
      fallback: "Arthroscopy",
    });

    const finalInvNo =
      invNoRaw || `UNNUMBERED-${(monthTab || "SHEET").replace(/\s+/g, "")}-${groups.length + 1}`;

    const grp: ParsedSheetInvoice = {
      invoice_no: finalInvNo,
      invoice_date: invoiceDate,
      financial_month: financialMonth,
      division,
      institute_name: instituteName,
      doctor_name: doctorName,
      case_type: caseType,
      sales_rep: salesRep,
      cr_note: rawCrNote,
      paid_amount: derivedPaid,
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

    groups.push(grp);
    byInvNo.set(finalInvNo.toLowerCase(), grp);
    activeParent = grp;
  }

  return groups;
}

interface ExistingInvoiceSnapshot {
  id: string;
  invoice_no: string;
  institute_name: string;
  cr_note: number | string;
  paid_amount: number | string;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout: number | string | null;
  doctor_payout_status: DoctorPayoutStatus | null;
}

const NON_RECONCILED_PAYMENT_NOTES = new Set([
  "imported from daily raw sheet",
  "updated from daily raw sheet import",
  "synced from google sheet",
]);

export async function syncGoogleSheetToCrm(
  monthTab: string,
  rows: unknown[][]
): Promise<{ syncedInvoices: number; syncedItems: number }> {
  const parsedInvoices = parseGoogleSheetRows(monthTab, rows);
  if (parsedInvoices.length === 0) {
    return { syncedInvoices: 0, syncedItems: 0 };
  }

  // Load config items, aliases, Tally ledgers, and existing invoices in parallel
  const [cfgRes, aliasList, tallyRes, existingInvRows] = await Promise.all([
    supabase.from("config_items").select("category, name, normalized_name, is_archived").range(0, 4999),
    listConfigAliases(),
    supabase
      .from("tally_debtor_ledgers")
      .select("crm_institute_name, opening_balance, debit_billed, credit_collected, closing_balance")
      .range(0, 4999),
    (async () => {
      const all: ExistingInvoiceSnapshot[] = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data, error } = await supabase
          .from("invoices")
          .select(
            "id, invoice_no, institute_name, cr_note, paid_amount, payment_mode, payment_date, doctor_payout, doctor_payout_status"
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
  ]);

  if (cfgRes.error) throw new Error(cfgRes.error.message);
  if (tallyRes.error) throw new Error(tallyRes.error.message);

  // Institutes that have been mapped & reconciled with Tally ledgers
  const tallyReconciledInstitutes = new Set<string>();
  for (const t of tallyRes.data ?? []) {
    const crmName = String(t.crm_institute_name ?? "").trim().toLowerCase();
    if (!crmName) continue;
    const hasActivity =
      Number(t.opening_balance || 0) !== 0 ||
      Number(t.debit_billed || 0) !== 0 ||
      Number(t.credit_collected || 0) !== 0 ||
      Number(t.closing_balance || 0) !== 0;
    if (hasActivity) {
      tallyReconciledInstitutes.add(crmName);
    }
  }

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

    return {
      ...inv,
      institute_name: instituteName,
      doctor_name: doctorName,
      case_type: caseType,
      sales_rep: salesRep,
      division,
      items,
    };
  });

  if (newConfigBatch.length > 0) {
    await supabase.from("config_items").insert(newConfigBatch);
  }

  const existingByInvNo = new Map<string, ExistingInvoiceSnapshot>();
  for (const inv of existingInvRows) {
    existingByInvNo.set(String(inv.invoice_no).trim().toLowerCase(), inv);
  }

  // Fetch existing payments for matched existing invoices to identify manual/Tally-reconciled records
  const matchedExistingIds = normalizedInvoices
    .map((inv) => existingByInvNo.get(inv.invoice_no.trim().toLowerCase())?.id)
    .filter((id): id is string => Boolean(id));

  const manualPaymentInvoiceIds = new Set<string>();
  for (let i = 0; i < matchedExistingIds.length; i += 150) {
    const slice = matchedExistingIds.slice(i, i + 150);
    const { data: payRows, error: payErr } = await supabase
      .from("invoice_payments")
      .select("invoice_id, notes")
      .in("invoice_id", slice)
      .range(0, 4999);
    if (payErr) throw new Error(payErr.message);

    for (const p of payRows ?? []) {
      const noteNorm = String(p.notes ?? "").trim().toLowerCase();
      const isSheetAutoNote =
        NON_RECONCILED_PAYMENT_NOTES.has(noteNorm) ||
        noteNorm.startsWith("synced from google sheet");
      if (!isSheetAutoNote) {
        manualPaymentInvoiceIds.add(p.invoice_id);
      }
    }
  }

  interface UpsertRow {
    id?: string;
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

  const newRows: UpsertRow[] = [];
  const updateRows: (UpsertRow & { id: string })[] = [];
  const itemsByInvNo = new Map<string, ParsedSheetItem[]>();
  const paymentMetaByInvNo = new Map<
    string,
    { paid_amount: number; payment_date: string; payment_mode: PaymentMode; ref: string; preservePayments: boolean }
  >();

  for (const inv of normalizedInvoices) {
    const invKey = inv.invoice_no.trim().toLowerCase();
    const { financialMonth } = deriveFinancialMonth(inv.invoice_date);
    const baseAmount = inv.items.reduce((s, it) => s + Number(it.amount || 0), 0);

    let crNote = Math.max(0, Number(inv.cr_note || 0));
    let netTotal = Math.max(0, baseAmount - crNote);
    let paidAmount = Math.min(netTotal, Math.max(0, Number(inv.paid_amount || 0)));
    let paymentMode: PaymentMode = inv.payment_mode;
    let paymentDate: string | null = paidAmount > 0 ? inv.payment_date || inv.invoice_date : inv.payment_date || null;
    let doctorPayout = Math.max(0, Number(inv.doctor_payout || 0));
    let doctorPayoutStatus: DoctorPayoutStatus = inv.doctor_payout_status;

    const existing = existingByInvNo.get(invKey);
    let preserveReconciledFinancials = false;

    if (existing) {
      const existingInstLower = String(existing.institute_name || "").trim().toLowerCase();
      const existingPaid = Number(existing.paid_amount || 0);
      const existingCr = Number(existing.cr_note || 0);
      const hasManualPayment = manualPaymentInvoiceIds.has(existing.id);
      const hasTallyLedger = tallyReconciledInstitutes.has(existingInstLower);

      if (hasManualPayment || (hasTallyLedger && (existingPaid > 0 || existingCr > 0))) {
        preserveReconciledFinancials = true;
        crNote = Math.max(0, existingCr);
        netTotal = Math.max(0, baseAmount - crNote);
        paidAmount = Math.min(netTotal, Math.max(0, existingPaid));
        paymentMode = existing.payment_mode || paymentMode;
        paymentDate = existing.payment_date ?? paymentDate;
      }

      if (existing.doctor_payout_status === "paid") {
        doctorPayoutStatus = "paid";
        if (doctorPayout === 0 && Number(existing.doctor_payout || 0) > 0) {
          doctorPayout = Number(existing.doctor_payout || 0);
        }
      }

      updateRows.push({
        id: existing.id,
        invoice_no: existing.invoice_no,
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
    } else {
      newRows.push({
        invoice_no: inv.invoice_no,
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
    }

    itemsByInvNo.set(invKey, inv.items);
    paymentMetaByInvNo.set(invKey, {
      paid_amount: paidAmount,
      payment_date: paymentDate || inv.invoice_date,
      payment_mode: paymentMode,
      ref: inv.pay_invoice_ref,
      preservePayments: preserveReconciledFinancials,
    });
  }

  const savedIdByInvKey = new Map<string, string>();

  // Bulk upsert new invoices in chunks of 200
  for (let i = 0; i < newRows.length; i += 200) {
    const slice = newRows.slice(i, i + 200);
    const { data, error } = await supabase
      .from("invoices")
      .upsert(slice, { onConflict: "invoice_no" })
      .select("id, invoice_no");
    if (error) throw new Error(`Bulk insert failed: ${error.message}`);
    for (const r of data ?? []) {
      savedIdByInvKey.set(String(r.invoice_no).trim().toLowerCase(), r.id);
    }
  }

  // Bulk upsert existing invoices in chunks of 200
  for (let i = 0; i < updateRows.length; i += 200) {
    const slice = updateRows.slice(i, i + 200);
    const { data, error } = await supabase
      .from("invoices")
      .upsert(slice, { onConflict: "id" })
      .select("id, invoice_no");
    if (error) throw new Error(`Bulk update failed: ${error.message}`);
    for (const r of data ?? []) {
      savedIdByInvKey.set(String(r.invoice_no).trim().toLowerCase(), r.id);
    }
  }

  // Replace invoice_items for all updated invoices, and refresh non-reconciled invoice_payments
  const updateIdsToReplaceItems = updateRows.map((u) => u.id);
  const updateIdsToReplacePayments = updateRows
    .filter((u) => !paymentMetaByInvNo.get(u.invoice_no.trim().toLowerCase())?.preservePayments)
    .map((u) => u.id);

  for (let i = 0; i < updateIdsToReplaceItems.length; i += 150) {
    const slice = updateIdsToReplaceItems.slice(i, i + 150);
    const { error } = await supabase.from("invoice_items").delete().in("invoice_id", slice);
    if (error) throw new Error(`Failed clearing old invoice_items: ${error.message}`);
  }

  for (let i = 0; i < updateIdsToReplacePayments.length; i += 150) {
    const slice = updateIdsToReplacePayments.slice(i, i + 150);
    const { error } = await supabase.from("invoice_payments").delete().in("invoice_id", slice);
    if (error) throw new Error(`Failed clearing old invoice_payments: ${error.message}`);
  }

  // Bulk insert all new invoice_items & unreconciled invoice_payments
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
    if (payMeta && !payMeta.preservePayments && payMeta.paid_amount > 0) {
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
    syncedInvoices: newRows.length + updateRows.length,
    syncedItems: itemPayloads.length,
  };
}

import * as XLSX from "xlsx";
import { deriveFinancialMonth } from "./format";
import { canonicalizeName, inferDivision, inferDivisionFromItems, normalizePaymentMode } from "./normalize";
import { DivisionName, DoctorPayoutStatus, PaymentMode } from "./types";

export const ALL_MONTHLY_TABS_VALUE = "__ALL_MONTHLY__";

export type CrmFieldKey =
  | "invoice_date"
  | "invoice_no"
  | "division"
  | "institute"
  | "doctor"
  | "case_type"
  | "sales_rep"
  | "product"
  | "manufacturer"
  | "qty"
  | "amount"
  | "cr_note"
  | "total_amount"
  | "paid_amount"
  | "due_amount"
  | "payment_mode"
  | "payment_date"
  | "doctor_payout"
  | "doctor_payout_status";

export const FIELD_DEFS: { key: CrmFieldKey; label: string; aliases: string[] }[] = [
  { key: "invoice_date", label: "Date", aliases: ["date", "invoicedate", "billdate", "saledate"] },
  { key: "invoice_no", label: "Invoice No", aliases: ["invoiceno", "invno", "billno", "invoice", "invoicenumber"] },
  { key: "division", label: "Division", aliases: ["division", "div", "segment"] },
  {
    key: "institute",
    label: "Institute",
    aliases: ["institute", "hospital", "institutehospital", "party", "partyname", "customer"],
  },
  { key: "doctor", label: "Dr Name", aliases: ["drname", "doctor", "doctorname", "surgeon", "dr"] },
  { key: "case_type", label: "Case Type", aliases: ["casetype", "case", "procedure", "surgery"] },
  {
    key: "sales_rep",
    label: "PERSON (Sales Rep)",
    aliases: ["person", "salesrep", "salesperson", "rep", "executive", "staff"],
  },
  {
    key: "product",
    label: "Product",
    aliases: ["product", "productname", "item", "itemname", "description", "particulars"],
  },
  { key: "manufacturer", label: "Manufacturer", aliases: ["manufacturer", "brand", "company", "make", "mfr"] },
  { key: "qty", label: "QTY", aliases: ["qty", "quantity", "units", "pcs"] },
  {
    key: "amount",
    label: "Amount",
    aliases: ["lineamount", "amount", "itemamount", "basicamount", "value", "taxablevalue", "baseamount"],
  },
  { key: "cr_note", label: "Cr Note", aliases: ["crnote", "creditnote", "cn", "credit"] },
  {
    key: "total_amount",
    label: "Total Amount",
    aliases: ["totalamount", "nettotal", "netbilled", "netamount", "total", "grandtotal", "invoiceamount"],
  },
  {
    key: "paid_amount",
    label: "PAID",
    aliases: ["paid", "paidamount", "received", "collected", "paymentreceived"],
  },
  {
    key: "due_amount",
    label: "DUE",
    aliases: ["due", "pendingdue", "balance", "outstanding", "dueamount"],
  },
  { key: "payment_mode", label: "Mode", aliases: ["mode", "paymentmode", "paymode"] },
  { key: "payment_date", label: "Payment Date", aliases: ["paymentdate", "paiddate", "recddate"] },
  {
    key: "doctor_payout",
    label: "Doctor Payout",
    aliases: ["doctorpayout", "drpayout", "payout", "doctorfee", "surgeonpayout", "commission"],
  },
  {
    key: "doctor_payout_status",
    label: "Payout Status",
    aliases: ["payoutstatus", "doctorpayoutstatus", "drpayoutstatus"],
  },
];

export interface ExtractedItem {
  id: string;
  product_name: string;
  manufacturer: string;
  qty: number;
  amount: number;
}

export interface ExtractedInvoice {
  id: string;
  source_tab: string;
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
  base_amount?: number;
  total_amount?: number;
  due_amount?: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout: number;
  doctor_payout_status: DoctorPayoutStatus;
  items: ExtractedItem[];
}

export interface TabExtractionSummary {
  tabName: string;
  isMonthly: boolean;
  invoiceCount: number;
  itemCount: number;
  status: "extracted" | "empty" | "skipped_non_month";
}

export function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

const MONTH_TOKEN_MAP: Record<string, { num: string; defaultYear: string }> = {
  jan: { num: "01", defaultYear: "2027" },
  january: { num: "01", defaultYear: "2027" },
  feb: { num: "02", defaultYear: "2027" },
  february: { num: "02", defaultYear: "2027" },
  mar: { num: "03", defaultYear: "2027" },
  march: { num: "03", defaultYear: "2027" },
  apr: { num: "04", defaultYear: "2026" },
  april: { num: "04", defaultYear: "2026" },
  may: { num: "05", defaultYear: "2026" },
  jun: { num: "06", defaultYear: "2026" },
  june: { num: "06", defaultYear: "2026" },
  jul: { num: "07", defaultYear: "2026" },
  july: { num: "07", defaultYear: "2026" },
  aug: { num: "08", defaultYear: "2026" },
  august: { num: "08", defaultYear: "2026" },
  sep: { num: "09", defaultYear: "2026" },
  sept: { num: "09", defaultYear: "2026" },
  september: { num: "09", defaultYear: "2026" },
  oct: { num: "10", defaultYear: "2026" },
  october: { num: "10", defaultYear: "2026" },
  nov: { num: "11", defaultYear: "2026" },
  november: { num: "11", defaultYear: "2026" },
  dec: { num: "12", defaultYear: "2026" },
  december: { num: "12", defaultYear: "2026" },
};

const MONTHLY_TAB_REGEX =
  /(^|[^a-z])(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(\s*[-'_\d]|$)/i;

const NON_MONTH_TAB_EXACT = new Set([
  "executive dashboard",
  "master_data",
  "master data",
  "arthroscopy",
  "bonesurg",
  "npwt",
  "doctor analytics",
  "institute analytics",
  "product & brand sales",
  "product and brand sales",
  "config_lists",
  "config lists",
  "summary",
  "master",
  "pivot",
  "template",
  "daily sales",
  "ledger",
]);

export function isMonthlySheetName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (/^sheet\d+$/i.test(lower) || NON_MONTH_TAB_EXACT.has(lower)) {
    return false;
  }
  return MONTHLY_TAB_REGEX.test(trimmed);
}

export function formatScopedInvoiceNo(
  rawInvNo: string,
  monthTab?: string,
  invoiceDate?: string
): string {
  const clean = String(rawInvNo ?? "").trim();
  if (!clean) return "";

  // Formal tax invoices (contain EMS/ or FY suffix like /26-27) & already-scoped numbers stay verbatim
  if (
    /ems\//i.test(clean) ||
    /\/2\d-2\d/i.test(clean) ||
    /^UNNUMBERED-/i.test(clean) ||
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\d{2}-/i.test(clean)
  ) {
    return clean;
  }

  const toShortTag = (iso: string): string => {
    const { financialMonth } = deriveFinancialMonth(iso);
    const [mon = "", yr = ""] = financialMonth.split(" ");
    return `${mon.slice(0, 3)}${yr.slice(-2)}`;
  };

  let monthTag = "";
  const cleanTab = String(monthTab ?? "").trim();
  if (cleanTab && isMonthlySheetName(cleanTab)) {
    monthTag = toShortTag(defaultDateFromSheetName(cleanTab));
  } else if (invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(invoiceDate.trim())) {
    monthTag = toShortTag(invoiceDate.trim());
  } else if (cleanTab) {
    monthTag = cleanTab.replace(/\s+/g, "");
  }

  return monthTag ? `${monthTag}-${clean}` : clean;
}

export function defaultDateFromSheetName(sheetName: string): string {
  const match = sheetName.match(MONTHLY_TAB_REGEX);
  if (!match) return new Date().toISOString().slice(0, 10);
  const token = match[2].toLowerCase();
  const info = MONTH_TOKEN_MAP[token];
  if (!info) return new Date().toISOString().slice(0, 10);

  const yr4 = sheetName.match(/\b(20\d{2})\b/);
  const yr2 = sheetName.match(/(?:^|[\s'-])(\d{2})\b/);
  const year = yr4 ? yr4[1] : yr2 ? `20${yr2[1]}` : info.defaultYear;
  return `${year}-${info.num}-01`;
}

export function parseExcelDate(val: unknown): string {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === "number") {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const dMonY = s.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s/-]+(\d{2,4})$/);
  if (dMonY) {
    const info = MONTH_TOKEN_MAP[dMonY[2].slice(0, 3).toLowerCase()];
    if (info) {
      const yr = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yr}-${info.num}-${dMonY[1].padStart(2, "0")}`;
    }
  }
  return "";
}

export function parseNum(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  let cleaned = String(val ?? "").replace(/(?:₹|inr|rs\.?|\/-|,|\s)/gi, "");
  if (!cleaned || cleaned === "-" || cleaned === "—") return 0;
  if (/^\(.+\)$/.test(cleaned)) {
    cleaned = `-${cleaned.slice(1, -1)}`;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const ALL_ALIAS_SET = new Set(FIELD_DEFS.flatMap((d) => d.aliases));

export function parseSheetWithAutoHeader(sheet: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
  if (matrix.length === 0) return { headers: [], rows: [] };

  let headerRowIdx = 0;
  let bestScore = -1;
  const scanLimit = Math.min(15, matrix.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] ?? [];
    let score = 0;
    for (const cell of row) {
      const norm = normalizeHeader(String(cell ?? ""));
      if (norm && ALL_ALIAS_SET.has(norm)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
    }
  }

  if (bestScore < 1) {
    // Fallback to standard first-row object parsing
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    const headerSet = new Set<string>();
    for (const r of rows) {
      for (const k of Object.keys(r)) {
        if (!k.startsWith("__EMPTY")) headerSet.add(k);
      }
    }
    return { headers: Array.from(headerSet), rows };
  }

  const rawHeaderCells = matrix[headerRowIdx] ?? [];
  const seen = new Map<string, number>();
  const colHeaders: string[] = rawHeaderCells.map((cell, idx) => {
    const base = String(cell ?? "").trim();
    if (!base) return `__EMPTY_${idx}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  const headers = colHeaders.filter((h) => !h.startsWith("__EMPTY_"));
  const rows: Record<string, unknown>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] ?? [];
    const hasAnyVal = rowArr.some((v) => String(v ?? "").trim() !== "");
    if (!hasAnyVal) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < colHeaders.length; c++) {
      obj[colHeaders[c]] = rowArr[c] ?? "";
    }
    rows.push(obj);
  }

  return { headers, rows };
}

export function autoDetectColumnMap(headers: string[]): Record<CrmFieldKey, string> {
  const detected = {} as Record<CrmFieldKey, string>;
  for (const def of FIELD_DEFS) {
    let match = "";
    for (const alias of def.aliases) {
      const exact = headers.find((h) => normalizeHeader(h) === alias);
      if (exact) {
        match = exact;
        break;
      }
    }
    if (!match) {
      for (const alias of def.aliases) {
        if (alias.length < 4) continue;
        const partial = headers.find((h) => normalizeHeader(h).includes(alias));
        if (partial) {
          match = partial;
          break;
        }
      }
    }
    detected[def.key] = match;
  }
  return detected;
}

export function extractGroupedInvoicesFromSheet(
  rows: Record<string, unknown>[],
  columnMap: Record<CrmFieldKey, string>,
  defaultDivision: DivisionName,
  sheetName: string
): ExtractedInvoice[] {
  if (rows.length === 0) return [];

  const getCell = (row: Record<string, unknown>, field: CrmFieldKey): unknown => {
    const col = columnMap[field];
    return col ? row[col] : "";
  };

  const groups: ExtractedInvoice[] = [];
  const byInvNo = new Map<string, ExtractedInvoice>();
  let activeParent: ExtractedInvoice | null = null;

  let lastDate = defaultDateFromSheetName(sheetName);
  let lastInstitute = "Apollo Hospital";
  let lastSalesRep = "Rahul Sen";

  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

  const recomputeTotals = (inv: ExtractedInvoice) => {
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
  };

  rows.forEach((row, idx) => {
    const prodRaw = String(getCell(row, "product") ?? "").trim();
    if (/^(total|grand\s*total|sub\s*total|total\s*amount)$/i.test(prodRaw)) {
      activeParent = null;
      return;
    }

    const invNoRaw = String(getCell(row, "invoice_no") ?? "").trim();
    const parsedDate = parseExcelDate(getCell(row, "invoice_date"));
    const scopedInvNo = formatScopedInvoiceNo(invNoRaw, sheetName, parsedDate || lastDate);
    const instRaw = String(getCell(row, "institute") ?? "").trim();
    const docRaw = String(getCell(row, "doctor") ?? "").trim();
    const caseRaw = String(getCell(row, "case_type") ?? "").trim();
    const repRaw = String(getCell(row, "sales_rep") ?? "").trim();
    const divRaw = String(getCell(row, "division") ?? "").trim();

    const cleanOpt = (s: string) => {
      const t = s.trim();
      return !t || ["-", "--", "na", "n/a", "nil", "none"].includes(t.toLowerCase()) ? "" : t;
    };
    const canonProduct = canonicalizeName("product", prodRaw);
    const mfrRaw = String(getCell(row, "manufacturer") ?? "").trim();
    const cleanMfr = cleanOpt(mfrRaw);
    const canonMfr = cleanMfr ? canonicalizeName("manufacturer", cleanMfr) : "";
    const qty = Math.max(1, parseNum(getCell(row, "qty")) || 1);
    const rawAmount = parseNum(getCell(row, "amount"));
    const rawTotal = parseNum(getCell(row, "total_amount"));
    const hasTotalCell =
      getCell(row, "total_amount") !== "" &&
      getCell(row, "total_amount") !== null &&
      getCell(row, "total_amount") !== undefined;
    const rawCrNote = round2(parseNum(getCell(row, "cr_note")));
    const rawPaidCell = getCell(row, "paid_amount");
    const hasPaidCell = rawPaidCell !== "" && rawPaidCell !== null && rawPaidCell !== undefined;
    const rawPaid = round2(parseNum(rawPaidCell));
    const rawDueCell = getCell(row, "due_amount");
    const hasDueCell = rawDueCell !== "" && rawDueCell !== null && rawDueCell !== undefined;
    const payModeRaw = String(getCell(row, "payment_mode") ?? "").trim();
    const payDate = parseExcelDate(getCell(row, "payment_date"));
    const rawPayout = Math.max(0, round2(parseNum(getCell(row, "doctor_payout"))));
    const rawPayoutStatus = String(getCell(row, "doctor_payout_status") ?? "")
      .trim()
      .toLowerCase();
    const derivedPayoutStatus: DoctorPayoutStatus =
      rawPayoutStatus === "paid"
        ? "paid"
        : rawPayoutStatus === "pending"
        ? "pending"
        : rawPayout > 0
        ? "pending"
        : "na";

    const lineAmount = round2(rawAmount !== 0 ? rawAmount : rawTotal !== 0 ? rawTotal + rawCrNote : 0);
    const derivedPaid = hasPaidCell
      ? rawPaid
      : hasDueCell && (hasTotalCell || rawAmount !== 0)
      ? round2((hasTotalCell ? rawTotal : round2(rawAmount - rawCrNote)) - parseNum(rawDueCell))
      : 0;

    if (!prodRaw) {
      if (!invNoRaw && activeParent && (lineAmount > 0 || rawCrNote > 0 || derivedPaid > 0 || rawPayout > 0)) {
        if (lineAmount > 0) {
          activeParent.items.push({
            id: `${sheetName}-item-${idx}`,
            product_name: activeParent.items[0]?.product_name || "Additional Item",
            manufacturer: canonMfr || activeParent.items[0]?.manufacturer || "",
            qty,
            amount: lineAmount,
          });
        }
        if (rawCrNote > 0) activeParent.cr_note += rawCrNote;
        if (derivedPaid > 0) activeParent.paid_amount += derivedPaid;
        if (rawPayout > 0) {
          activeParent.doctor_payout += rawPayout;
          if (activeParent.doctor_payout_status === "na") {
            activeParent.doctor_payout_status = derivedPayoutStatus === "na" ? "pending" : derivedPayoutStatus;
          }
        }
        recomputeTotals(activeParent);
      }
      return;
    }

    // 1. Continuation row: blank Invoice No appends to the previous row's parent invoice
    if (!invNoRaw && activeParent) {
      activeParent.items.push({
        id: `${sheetName}-item-${idx}`,
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote > 0) activeParent.cr_note += rawCrNote;
      if (derivedPaid > 0) activeParent.paid_amount += derivedPaid;
      if (rawPayout > 0) {
        activeParent.doctor_payout += rawPayout;
        if (activeParent.doctor_payout_status === "na") {
          activeParent.doctor_payout_status = derivedPayoutStatus === "na" ? "pending" : derivedPayoutStatus;
        }
      }
      // Re-evaluate division across all line items of this invoice
      activeParent.division = inferDivisionFromItems(activeParent.items, {
        explicitDivision: divRaw,
        caseType: activeParent.case_type,
        fallback: defaultDivision,
      });
      recomputeTotals(activeParent);
      return;
    }

    // 2. Repeated Invoice No on the same sheet appends to that parent invoice
    if (scopedInvNo && byInvNo.has(scopedInvNo.toLowerCase())) {
      const target = byInvNo.get(scopedInvNo.toLowerCase())!;
      target.items.push({
        id: `${sheetName}-item-${idx}`,
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount: lineAmount,
      });
      if (rawCrNote > 0) target.cr_note += rawCrNote;
      if (derivedPaid > 0) target.paid_amount += derivedPaid;
      if (rawPayout > 0) {
        target.doctor_payout += rawPayout;
        if (target.doctor_payout_status === "na") {
          target.doctor_payout_status = derivedPayoutStatus === "na" ? "pending" : derivedPayoutStatus;
        }
      }
      target.division = inferDivisionFromItems(target.items, {
        explicitDivision: divRaw,
        caseType: target.case_type,
        fallback: defaultDivision,
      });
      recomputeTotals(target);
      activeParent = target;
      return;
    }

    // 3. New parent invoice (non-empty Invoice No, or first row on sheet with no prior parent)
    const invoiceDate = parsedDate || lastDate;
    const instituteName = canonicalizeName("institute", instRaw || lastInstitute);
    const cleanDoc = cleanOpt(docRaw);
    const cleanCase = cleanOpt(caseRaw);
    const doctorName = cleanDoc ? canonicalizeName("doctor", cleanDoc) : "";
    const caseType = cleanCase ? canonicalizeName("case_type", cleanCase) : "";
    const salesRep = canonicalizeName("sales_rep", repRaw || lastSalesRep);

    lastDate = invoiceDate;
    lastInstitute = instituteName;
    lastSalesRep = salesRep;

    const { financialMonth } = deriveFinancialMonth(invoiceDate);
    const division = inferDivision({
      explicitDivision: divRaw,
      manufacturer: canonMfr,
      product: canonProduct,
      caseType,
      fallback: defaultDivision,
    });

    const finalInvNo =
      scopedInvNo || `UNNUMBERED-${sheetName.replace(/\s+/g, "")}-${groups.length + 1}`;

    const grp: ExtractedInvoice = {
      id: `${sheetName}-grp-${idx}-${finalInvNo}`,
      source_tab: sheetName,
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
      doctor_payout: rawPayout,
      doctor_payout_status: derivedPayoutStatus,
      base_amount: lineAmount,
      total_amount: round2(lineAmount - rawCrNote),
      due_amount: round2(round2(lineAmount - rawCrNote) - derivedPaid),
      items: [
        {
          id: `${sheetName}-item-${idx}`,
          product_name: canonProduct,
          manufacturer: canonMfr,
          qty,
          amount: lineAmount,
        },
      ],
    };
    recomputeTotals(grp);

    groups.push(grp);
    byInvNo.set(finalInvNo.toLowerCase(), grp);
    activeParent = grp;
  });

  return groups;
}

export function extractWorkbookAllMonthlyTabs(
  wb: XLSX.WorkBook,
  defaultDivision: DivisionName
): {
  invoices: ExtractedInvoice[];
  tabSummaries: TabExtractionSummary[];
} {
  const invoices: ExtractedInvoice[] = [];
  const tabSummaries: TabExtractionSummary[] = [];

  for (const tabName of wb.SheetNames) {
    const monthly = isMonthlySheetName(tabName);
    if (!monthly) {
      tabSummaries.push({
        tabName,
        isMonthly: false,
        invoiceCount: 0,
        itemCount: 0,
        status: "skipped_non_month",
      });
      continue;
    }

    const sheet = wb.Sheets[tabName];
    if (!sheet) continue;
    const { headers, rows } = parseSheetWithAutoHeader(sheet);
    if (headers.length === 0 || rows.length === 0) {
      tabSummaries.push({
        tabName,
        isMonthly: true,
        invoiceCount: 0,
        itemCount: 0,
        status: "empty",
      });
      continue;
    }

    const colMap = autoDetectColumnMap(headers);
    const extracted = extractGroupedInvoicesFromSheet(rows, colMap, defaultDivision, tabName);
    const itemCount = extracted.reduce((s, inv) => s + inv.items.length, 0);

    if (extracted.length === 0) {
      tabSummaries.push({
        tabName,
        isMonthly: true,
        invoiceCount: 0,
        itemCount: 0,
        status: "empty",
      });
      continue;
    }

    invoices.push(...extracted);
    tabSummaries.push({
      tabName,
      isMonthly: true,
      invoiceCount: extracted.length,
      itemCount,
      status: "extracted",
    });
  }

  return { invoices, tabSummaries };
}

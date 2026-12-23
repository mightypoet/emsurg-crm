import { deriveFinancialMonth, FY_MONTHS } from "./format";
import {
  buildConfigResolver,
  canonicalizeName,
  ConfigAliasRecord,
  inferDivision,
  inferDivisionFromItems,
  normalizePaymentMode,
  ResolverCategory,
  resolveNameWithConfig,
  stripKey,
} from "./normalize";
import { getSeedMetaMap } from "./seed";
import { formatScopedInvoiceNo } from "./rawSheetExtractor";
import { supabase } from "./supabase";
import {
  ConfigCategory,
  ConfigItem,
  DistributorDirectoryEntry,
  DivisionName,
  DoctorPayoutStatus,
  InvoiceInput,
  InvoiceItemRecord,
  InvoicePaymentRecord,
  InvoiceRecord,
  PartyLedgerEntryRecord,
  PartyLedgerVoucherType,
  PartyNameMapping,
  PaymentMode,
  TallyDebtorLedger,
} from "./types";

interface DbConfigRow {
  id: string;
  category: ConfigCategory;
  name: string;
  normalized_name: string;
  is_archived: boolean;
  created_at: string;
}

interface DbInvoiceRow {
  id: string;
  invoice_no: string;
  invoice_date: string;
  financial_month: string;
  division: DivisionName;
  institute_name: string;
  doctor_name: string;
  case_type: string;
  sales_rep: string;
  base_amount: number | string;
  cr_note: number | string;
  net_total: number | string;
  paid_amount: number | string;
  pending_due: number | string;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout: number | string | null;
  doctor_payout_status: DoctorPayoutStatus | null;
  created_at: string;
}

interface DbInvoiceItemRow {
  id: string;
  invoice_id: string;
  product_name: string;
  manufacturer: string;
  qty: number | string;
  amount: number | string;
  created_at: string;
}

interface DbInvoicePaymentRow {
  id: string;
  invoice_id: string;
  payment_date: string;
  amount: number | string;
  payment_mode: PaymentMode;
  notes: string | null;
  created_at: string;
}

function mapConfigRow(row: DbConfigRow, metaMap: Map<string, string>): ConfigItem {
  const key = `${row.category}::${(row.normalized_name || row.name).toLowerCase()}`;
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    normalized_name: row.normalized_name,
    is_archived: Boolean(row.is_archived),
    is_active: row.is_archived ? 0 : 1,
    meta: metaMap.get(key) ?? null,
    created_at: row.created_at,
  };
}

function monthKeyFromFinancialMonth(finMonth?: string | null): string | null {
  const clean = String(finMonth || "").trim().toLowerCase();
  if (!clean) return null;
  const hit = FY_MONTHS.find((m) => m.financialMonth.toLowerCase() === clean);
  return hit ? hit.monthKey : null;
}

function mapInvoiceRow(
  row: DbInvoiceRow,
  items: InvoiceItemRecord[],
  payments: InvoicePaymentRecord[]
): InvoiceRecord {
  const { monthKey: dateMonthKey, financialMonth } = deriveFinancialMonth(row.invoice_date);
  const monthKey = monthKeyFromFinancialMonth(row.financial_month) || dateMonthKey;
  const totalQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const baseAmt = round2(Number(row.base_amount || 0));
  const crAmt = round2(Number(row.cr_note || 0));
  const paidAmt = round2(Number(row.paid_amount || 0));
  const netTotal = round2(baseAmt - crAmt);
  const pendingDue = round2(netTotal - paidAmt);
  return {
    id: row.id,
    invoice_no: row.invoice_no,
    invoice_date: row.invoice_date,
    financial_month: row.financial_month || financialMonth,
    month_key: monthKey,
    division: row.division,
    institute_id: row.institute_name,
    institute_name: row.institute_name,
    doctor_id: row.doctor_name,
    doctor_name: row.doctor_name,
    case_type_id: row.case_type,
    case_type: row.case_type,
    case_type_name: row.case_type,
    sales_rep_id: row.sales_rep,
    sales_rep: row.sales_rep,
    sales_rep_name: row.sales_rep,
    base_amount: baseAmt,
    cr_note: crAmt,
    net_total: netTotal,
    paid_amount: paidAmt,
    pending_due: pendingDue,
    payment_mode: row.payment_mode,
    payment_date: row.payment_date,
    doctor_payout: Number(row.doctor_payout || 0),
    doctor_payout_status:
      row.doctor_payout_status || (Number(row.doctor_payout || 0) > 0 ? "pending" : "na"),
    items,
    payments,
    total_qty: totalQty,
    created_at: row.created_at,
  };
}

export async function listConfigItems(
  category?: ConfigCategory,
  includeInactive = false
): Promise<ConfigItem[]> {
  let query = supabase
    .from("config_items")
    .select("id, category, name, normalized_name, is_archived, created_at")
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (category) {
    query = query.eq("category", category);
  }
  if (!includeInactive) {
    query = query.eq("is_archived", false);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const metaMap = getSeedMetaMap();
  return ((data ?? []) as DbConfigRow[]).map((r) => mapConfigRow(r, metaMap));
}

export async function createConfigItem(category: ConfigCategory, name: string): Promise<ConfigItem> {
  const cleanName = name.trim().replace(/\s+/g, " ");
  if (!cleanName) {
    throw new Error("Name cannot be empty");
  }
  const normalized = cleanName.toLowerCase();

  const { data: existing, error: checkErr } = await supabase
    .from("config_items")
    .select("id, name")
    .eq("category", category)
    .eq("normalized_name", normalized)
    .maybeSingle();

  if (checkErr) throw new Error(checkErr.message);
  if (existing) {
    throw new Error(`Duplicate entry: "${existing.name}" already exists in ${category}`);
  }

  const { data, error } = await supabase
    .from("config_items")
    .insert({ category, name: cleanName, is_archived: false })
    .select("id, category, name, normalized_name, is_archived, created_at")
    .single();

  if (error || !data) throw new Error(error?.message || "Failed to create config item");
  return mapConfigRow(data as DbConfigRow, getSeedMetaMap());
}

export async function updateConfigItem(
  id: string,
  updates: { name?: string; is_archived?: boolean; is_active?: number }
): Promise<ConfigItem> {
  const { data: current, error: findErr } = await supabase
    .from("config_items")
    .select("id, category, name, normalized_name, is_archived, created_at")
    .eq("id", id)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!current) throw new Error("Config item not found");

  const nextName = updates.name !== undefined ? updates.name.trim().replace(/\s+/g, " ") : current.name;
  if (!nextName) throw new Error("Name cannot be empty");
  const nextNormalized = nextName.toLowerCase();

  if (nextNormalized !== current.normalized_name) {
    const { data: dup, error: dupErr } = await supabase
      .from("config_items")
      .select("id, name")
      .eq("category", current.category)
      .eq("normalized_name", nextNormalized)
      .neq("id", id)
      .maybeSingle();
    if (dupErr) throw new Error(dupErr.message);
    if (dup) {
      throw new Error(`Duplicate entry: "${dup.name}" already exists in ${current.category}`);
    }
  }

  const nextArchived =
    updates.is_archived !== undefined
      ? updates.is_archived
      : updates.is_active !== undefined
      ? updates.is_active === 0
      : current.is_archived;

  const { data: updated, error: updErr } = await supabase
    .from("config_items")
    .update({ name: nextName, is_archived: nextArchived })
    .eq("id", id)
    .select("id, category, name, normalized_name, is_archived, created_at")
    .single();

  if (updErr || !updated) throw new Error(updErr?.message || "Failed to update config item");
  return mapConfigRow(updated as DbConfigRow, getSeedMetaMap());
}

export async function deleteConfigItem(id: string): Promise<{ deleted: boolean; deactivated?: boolean }> {
  const { data: item, error: findErr } = await supabase
    .from("config_items")
    .select("id, category, name")
    .eq("id", id)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!item) throw new Error("Config item not found");

  let isUsed = false;
  if (item.category === "institute") {
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .ilike("institute_name", item.name);
    isUsed = (count ?? 0) > 0;
  } else if (item.category === "doctor") {
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .ilike("doctor_name", item.name);
    isUsed = (count ?? 0) > 0;
  } else if (item.category === "case_type") {
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .ilike("case_type", item.name);
    isUsed = (count ?? 0) > 0;
  } else if (item.category === "sales_rep") {
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .ilike("sales_rep", item.name);
    isUsed = (count ?? 0) > 0;
  } else if (item.category === "product") {
    const { count } = await supabase
      .from("invoice_items")
      .select("id", { count: "exact", head: true })
      .ilike("product_name", item.name);
    isUsed = (count ?? 0) > 0;
  } else if (item.category === "manufacturer") {
    const { count } = await supabase
      .from("invoice_items")
      .select("id", { count: "exact", head: true })
      .ilike("manufacturer", item.name);
    isUsed = (count ?? 0) > 0;
  }

  if (isUsed) {
    const { error } = await supabase.from("config_items").update({ is_archived: true }).eq("id", id);
    if (error) throw new Error(error.message);
    return { deleted: false, deactivated: true };
  }

  const { error } = await supabase.from("config_items").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { deleted: true };
}

export async function listInvoices(filters?: {
  monthKey?: string;
  division?: string;
  instituteName?: string;
  doctorName?: string;
  search?: string;
}): Promise<InvoiceRecord[]> {
  // Paginate invoices in chunks of 1000 so multi-month datasets are never truncated
  const invoices: DbInvoiceRow[] = [];
  let pageFrom = 0;
  const PAGE_SIZE = 1000;

  while (true) {
    let invQuery = supabase
      .from("invoices")
      .select("*")
      .order("invoice_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(pageFrom, pageFrom + PAGE_SIZE - 1);

    if (filters?.division && filters.division !== "ALL") {
      invQuery = invQuery.eq("division", filters.division);
    }
    if (filters?.instituteName) {
      invQuery = invQuery.eq("institute_name", filters.instituteName);
    }
    if (filters?.doctorName) {
      invQuery = invQuery.eq("doctor_name", filters.doctorName);
    }

    const { data: pageRows, error: invErr } = await invQuery;
    if (invErr) throw new Error(invErr.message);

    const chunk = (pageRows ?? []) as DbInvoiceRow[];
    invoices.push(...chunk);
    if (chunk.length < PAGE_SIZE) break;
    pageFrom += PAGE_SIZE;
  }

  if (invoices.length === 0) return [];

  const invoiceIds = invoices.map((r) => r.id);

  // Fetch invoice_items & invoice_payments in chunked ID batches (avoid URL length & 1000-row limits)
  const itemsData: DbInvoiceItemRow[] = [];
  const paymentsData: DbInvoicePaymentRow[] = [];
  const ID_CHUNK = 150;

  for (let i = 0; i < invoiceIds.length; i += ID_CHUNK) {
    const idSlice = invoiceIds.slice(i, i + ID_CHUNK);
    const [itemsRes, paymentsRes] = await Promise.all([
      supabase
        .from("invoice_items")
        .select("*")
        .in("invoice_id", idSlice)
        .order("created_at", { ascending: true })
        .range(0, 4999),
      supabase
        .from("invoice_payments")
        .select("*")
        .in("invoice_id", idSlice)
        .order("payment_date", { ascending: true })
        .order("created_at", { ascending: true })
        .range(0, 4999),
    ]);

    if (itemsRes.error) throw new Error(itemsRes.error.message);
    if (paymentsRes.error) throw new Error(paymentsRes.error.message);

    itemsData.push(...((itemsRes.data ?? []) as DbInvoiceItemRow[]));
    paymentsData.push(...((paymentsRes.data ?? []) as DbInvoicePaymentRow[]));
  }

  const itemsByInv = new Map<string, InvoiceItemRecord[]>();
  for (const it of itemsData) {
    if (!itemsByInv.has(it.invoice_id)) itemsByInv.set(it.invoice_id, []);
    itemsByInv.get(it.invoice_id)!.push({
      id: it.id,
      invoice_id: it.invoice_id,
      product_name: it.product_name,
      manufacturer: it.manufacturer,
      manufacturer_name: it.manufacturer,
      qty: Number(it.qty || 0),
      amount: Number(it.amount || 0),
      created_at: it.created_at,
    });
  }

  const paymentsByInv = new Map<string, InvoicePaymentRecord[]>();
  for (const pay of paymentsData) {
    if (!paymentsByInv.has(pay.invoice_id)) paymentsByInv.set(pay.invoice_id, []);
    paymentsByInv.get(pay.invoice_id)!.push({
      id: pay.id,
      invoice_id: pay.invoice_id,
      payment_date: pay.payment_date,
      amount: Number(pay.amount || 0),
      payment_mode: pay.payment_mode,
      notes: pay.notes,
      created_at: pay.created_at,
    });
  }

  let mapped = invoices.map((row) =>
    mapInvoiceRow(row, itemsByInv.get(row.id) ?? [], paymentsByInv.get(row.id) ?? [])
  );

  if (filters?.monthKey && filters.monthKey !== "ALL") {
    mapped = mapped.filter((inv) => inv.month_key === filters.monthKey);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    mapped = mapped.filter((inv) => {
      const hitHeader =
        inv.invoice_no.toLowerCase().includes(q) ||
        inv.institute_name.toLowerCase().includes(q) ||
        inv.doctor_name.toLowerCase().includes(q) ||
        inv.case_type_name.toLowerCase().includes(q) ||
        inv.sales_rep_name.toLowerCase().includes(q);
      const hitItem = inv.items.some(
        (it) =>
          it.product_name.toLowerCase().includes(q) ||
          it.manufacturer.toLowerCase().includes(q)
      );
      return hitHeader || hitItem;
    });
  }

  return mapped;
}

export async function getInvoiceById(id: string): Promise<InvoiceRecord | null> {
  const { data: row, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!row) return null;

  const [itemsRes, payRes] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("*")
      .eq("invoice_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("invoice_payments")
      .select("*")
      .eq("invoice_id", id)
      .order("payment_date", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (payRes.error) throw new Error(payRes.error.message);

  const items: InvoiceItemRecord[] = ((itemsRes.data ?? []) as DbInvoiceItemRow[]).map((it) => ({
    id: it.id,
    invoice_id: it.invoice_id,
    product_name: it.product_name,
    manufacturer: it.manufacturer,
    manufacturer_name: it.manufacturer,
    qty: Number(it.qty || 0),
    amount: Number(it.amount || 0),
    created_at: it.created_at,
  }));

  const payments: InvoicePaymentRecord[] = ((payRes.data ?? []) as DbInvoicePaymentRow[]).map((p) => ({
    id: p.id,
    invoice_id: p.invoice_id,
    payment_date: p.payment_date,
    amount: Number(p.amount || 0),
    payment_mode: p.payment_mode,
    notes: p.notes,
    created_at: p.created_at,
  }));

  return mapInvoiceRow(row as DbInvoiceRow, items, payments);
}

export async function createInvoice(input: InvoiceInput): Promise<InvoiceRecord> {
  const cleanInvNo = input.invoice_no?.trim();
  if (!cleanInvNo) throw new Error("Invoice No is required");
  if (!input.invoice_date) throw new Error("Invoice Date is required");
  if (!input.items || input.items.length === 0) {
    throw new Error("At least one product line item is required");
  }

  const { data: dup, error: dupErr } = await supabase
    .from("invoices")
    .select("id")
    .ilike("invoice_no", cleanInvNo)
    .maybeSingle();

  if (dupErr) throw new Error(dupErr.message);
  if (dup) {
    throw new Error(`Invoice No "${cleanInvNo}" already exists`);
  }

  const { financialMonth } = deriveFinancialMonth(input.invoice_date);
  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const baseAmount = round2(input.items.reduce((sum, it) => sum + Number(it.amount || 0), 0));
  const crNote = round2(Number(input.cr_note || 0));
  const netTotal = round2(baseAmount - crNote);
  const paidAmount = round2(Number(input.paid_amount || 0));
  const pendingDue = round2(netTotal - paidAmount);
  const doctorPayout = Math.max(0, Number(input.doctor_payout || 0));
  const doctorPayoutStatus: DoctorPayoutStatus =
    input.doctor_payout_status || (doctorPayout > 0 ? "pending" : "na");

  const { data: insertedInv, error: insErr } = await supabase
    .from("invoices")
    .insert({
      invoice_no: cleanInvNo,
      invoice_date: input.invoice_date,
      financial_month: financialMonth,
      division: input.division,
      institute_name: input.institute_name.trim(),
      doctor_name: input.doctor_name.trim(),
      case_type: input.case_type.trim(),
      sales_rep: input.sales_rep.trim(),
      base_amount: baseAmount,
      cr_note: crNote,
      paid_amount: paidAmount,
      payment_mode: input.payment_mode || "Credit",
      payment_date: paidAmount > 0 ? input.payment_date || input.invoice_date : input.payment_date || null,
      doctor_payout: doctorPayout,
      doctor_payout_status: doctorPayoutStatus,
    })
    .select("id")
    .single();

  if (insErr || !insertedInv) {
    throw new Error(insErr?.message || "Failed to create invoice");
  }

  const invoiceId = insertedInv.id as string;

  const itemPayloads = input.items.map((it) => ({
    invoice_id: invoiceId,
    product_name: it.product_name.trim(),
    manufacturer: it.manufacturer.trim(),
    qty: Math.max(1, Number(it.qty || 1)),
    amount: Math.max(0, Number(it.amount || 0)),
  }));

  const { error: itemErr } = await supabase.from("invoice_items").insert(itemPayloads);
  if (itemErr) {
    await supabase.from("invoices").delete().eq("id", invoiceId);
    throw new Error(`Failed saving invoice line items: ${itemErr.message}`);
  }

  if (paidAmount > 0) {
    const { error: payErr } = await supabase.from("invoice_payments").insert({
      invoice_id: invoiceId,
      payment_date: input.payment_date || input.invoice_date,
      amount: paidAmount,
      payment_mode: input.payment_mode || "NEFT",
      notes: pendingDue === 0 ? "Full settlement on entry" : "Initial payment on entry",
    });
    if (payErr) throw new Error(`Failed saving payment log: ${payErr.message}`);
  }

  return (await getInvoiceById(invoiceId))!;
}

export async function updateInvoice(id: string, input: InvoiceInput): Promise<InvoiceRecord> {
  const existing = await getInvoiceById(id);
  if (!existing) throw new Error("Invoice not found");
  const cleanInvNo = input.invoice_no?.trim();
  if (!cleanInvNo) throw new Error("Invoice No is required");
  if (!input.items || input.items.length === 0) {
    throw new Error("At least one product line item is required");
  }

  const { data: dup, error: dupErr } = await supabase
    .from("invoices")
    .select("id")
    .ilike("invoice_no", cleanInvNo)
    .neq("id", id)
    .maybeSingle();

  if (dupErr) throw new Error(dupErr.message);
  if (dup) throw new Error(`Invoice No "${cleanInvNo}" already exists`);

  const { financialMonth } = deriveFinancialMonth(input.invoice_date);
  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const baseAmount = round2(input.items.reduce((sum, it) => sum + Number(it.amount || 0), 0));
  const crNote = round2(Number(input.cr_note || 0));
  const paidAmount = round2(Number(input.paid_amount || 0));
  const doctorPayout = Math.max(0, Number(input.doctor_payout ?? existing.doctor_payout ?? 0));
  const doctorPayoutStatus: DoctorPayoutStatus =
    input.doctor_payout_status || (doctorPayout > 0 ? existing.doctor_payout_status || "pending" : "na");

  const { error: updErr } = await supabase
    .from("invoices")
    .update({
      invoice_no: cleanInvNo,
      invoice_date: input.invoice_date,
      financial_month: financialMonth,
      division: input.division,
      institute_name: input.institute_name.trim(),
      doctor_name: input.doctor_name.trim(),
      case_type: input.case_type.trim(),
      sales_rep: input.sales_rep.trim(),
      base_amount: baseAmount,
      cr_note: crNote,
      paid_amount: paidAmount,
      payment_mode: input.payment_mode || "Credit",
      payment_date: paidAmount > 0 ? input.payment_date || input.invoice_date : input.payment_date || null,
      doctor_payout: doctorPayout,
      doctor_payout_status: doctorPayoutStatus,
    })
    .eq("id", id);

  if (updErr) throw new Error(updErr.message);

  const { error: delItemsErr } = await supabase.from("invoice_items").delete().eq("invoice_id", id);
  if (delItemsErr) throw new Error(delItemsErr.message);

  const { error: insItemsErr } = await supabase.from("invoice_items").insert(
    input.items.map((it) => ({
      invoice_id: id,
      product_name: it.product_name.trim(),
      manufacturer: it.manufacturer.trim(),
      qty: Math.max(1, Number(it.qty || 1)),
      amount: Math.max(0, Number(it.amount || 0)),
    }))
  );
  if (insItemsErr) throw new Error(insItemsErr.message);

  const delta = paidAmount - existing.paid_amount;
  if (Math.abs(delta) > 0.01) {
    if (paidAmount === 0) {
      await supabase.from("invoice_payments").delete().eq("invoice_id", id);
    } else if (delta > 0) {
      await supabase.from("invoice_payments").insert({
        invoice_id: id,
        payment_date: input.payment_date || new Date().toISOString().slice(0, 10),
        amount: delta,
        payment_mode: input.payment_mode || "NEFT",
        notes: "Adjusted via invoice edit",
      });
    } else {
      await supabase.from("invoice_payments").delete().eq("invoice_id", id);
      await supabase.from("invoice_payments").insert({
        invoice_id: id,
        payment_date: input.payment_date || input.invoice_date,
        amount: paidAmount,
        payment_mode: input.payment_mode || "NEFT",
        notes: "Reconciled via invoice edit",
      });
    }
  }

  return (await getInvoiceById(id))!;
}

export async function deleteInvoice(id: string): Promise<boolean> {
  await supabase.from("invoice_items").delete().eq("invoice_id", id);
  await supabase.from("invoice_payments").delete().eq("invoice_id", id);
  const { data, error } = await supabase.from("invoices").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

export async function recordInvoicePayment(
  invoiceId: string,
  payment: {
    amount: number;
    payment_mode: PaymentMode;
    payment_date: string;
    reference_no?: string | null;
    remarks?: string | null;
    cr_note_adjustment?: number;
  }
): Promise<InvoiceRecord> {
  const existing = await getInvoiceById(invoiceId);
  if (!existing) throw new Error("Invoice not found");

  const payAmt = Math.max(0, Number(payment.amount || 0));
  const crAdj = Math.max(0, Number(payment.cr_note_adjustment || 0));
  if (payAmt <= 0 && crAdj <= 0) {
    throw new Error("Enter a payment amount or credit note adjustment greater than 0");
  }

  const newCrNote = existing.cr_note + crAdj;
  const newNetTotal = existing.base_amount - newCrNote;
  const newPaid = existing.paid_amount + payAmt;
  const newDue = newNetTotal - newPaid;

  if (payAmt > 0) {
    const noteParts = [
      payment.reference_no ? `Ref: ${payment.reference_no}` : "",
      payment.remarks || (newDue === 0 ? "Final settlement" : "Partial payment"),
    ].filter(Boolean);

    const { error: payErr } = await supabase.from("invoice_payments").insert({
      invoice_id: invoiceId,
      payment_date: payment.payment_date,
      amount: payAmt,
      payment_mode: payment.payment_mode,
      notes: noteParts.join(" — "),
    });
    if (payErr) throw new Error(payErr.message);
  }

  const { error: updErr } = await supabase
    .from("invoices")
    .update({
      cr_note: newCrNote,
      paid_amount: newPaid,
      payment_mode: payAmt > 0 ? payment.payment_mode : existing.payment_mode,
      payment_date: payAmt > 0 ? payment.payment_date : existing.payment_date,
    })
    .eq("id", invoiceId);

  if (updErr) throw new Error(updErr.message);
  return (await getInvoiceById(invoiceId))!;
}

export interface BulkImportRow {
  invoice_no?: string;
  invoice_date?: string;
  division?: string;
  institute?: string;
  doctor?: string;
  case_type?: string;
  sales_rep?: string;
  product: string;
  manufacturer?: string;
  qty: number;
  amount: number;
  cr_note?: number;
  paid_amount?: number;
  payment_mode?: string;
  payment_date?: string;
  doctor_payout?: number;
  doctor_payout_status?: DoctorPayoutStatus;
}

export interface GroupedImportInvoice {
  invoice_no: string;
  invoice_date: string;
  division: DivisionName;
  institute_name: string;
  doctor_name: string;
  case_type: string;
  sales_rep: string;
  cr_note: number;
  paid_amount: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout?: number;
  doctor_payout_status?: DoctorPayoutStatus;
  items: {
    product_name: string;
    manufacturer: string;
    qty: number;
    amount: number;
  }[];
}

export interface ImportSummaryResult {
  importedInvoices: number;
  updatedInvoices: number;
  importedItems: number;
  skippedDuplicates: number;
  createdConfigs: { category: ConfigCategory; name: string }[];
  errors: string[];
}

export function groupRawRowsToInvoices(
  rows: BulkImportRow[],
  defaultDivision: DivisionName = "Arthroscopy"
): GroupedImportInvoice[] {
  const groups: GroupedImportInvoice[] = [];
  const byInvoiceNo = new Map<string, GroupedImportInvoice>();
  let activeParent: GroupedImportInvoice | null = null;

  let lastDate = "2026-04-01";
  let lastInstitute = "Apollo Hospital";
  let lastSalesRep = "Rahul Sen";

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const prodRaw = (r.product || "").trim();
    if (!prodRaw || /^(total|grand total|sub\s*total)$/i.test(prodRaw)) continue;

    const invNoRaw = r.invoice_no?.trim() || "";
    const invDatePeek = r.invoice_date?.trim() || lastDate;
    const scopedInvNo = formatScopedInvoiceNo(invNoRaw, undefined, invDatePeek);
    const canonProduct = canonicalizeName("product", prodRaw);
    const cleanMfr = (r.manufacturer || "").trim();
    const canonMfr = cleanMfr ? canonicalizeName("manufacturer", cleanMfr) : "";
    const qty = Math.max(1, Number(r.qty || 1));
    const amount = Math.max(0, Number(r.amount || 0));
    const crNote = Math.max(0, Number(r.cr_note || 0));
    const paidAmount = Math.max(0, Number(r.paid_amount || 0));
    const docPayout = Math.max(0, Number(r.doctor_payout || 0));

    // Continuation row (blank Invoice No) belongs to the previous row's parent invoice
    if (!invNoRaw && activeParent) {
      activeParent.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount,
      });
      if (crNote > 0) activeParent.cr_note += crNote;
      if (paidAmount > 0) activeParent.paid_amount += paidAmount;
      if (docPayout > 0) {
        activeParent.doctor_payout = Number(activeParent.doctor_payout || 0) + docPayout;
        if (!activeParent.doctor_payout_status || activeParent.doctor_payout_status === "na") {
          activeParent.doctor_payout_status = "pending";
        }
      }
      activeParent.division = inferDivisionFromItems(activeParent.items, {
        caseType: activeParent.case_type,
        fallback: defaultDivision,
      });
      continue;
    }

    if (scopedInvNo && byInvoiceNo.has(scopedInvNo.toLowerCase())) {
      const target = byInvoiceNo.get(scopedInvNo.toLowerCase())!;
      target.items.push({
        product_name: canonProduct,
        manufacturer: canonMfr,
        qty,
        amount,
      });
      if (crNote > 0) target.cr_note += crNote;
      if (paidAmount > 0) target.paid_amount += paidAmount;
      if (docPayout > 0) {
        target.doctor_payout = Number(target.doctor_payout || 0) + docPayout;
        if (!target.doctor_payout_status || target.doctor_payout_status === "na") {
          target.doctor_payout_status = "pending";
        }
      }
      target.division = inferDivisionFromItems(target.items, {
        caseType: target.case_type,
        fallback: defaultDivision,
      });
      activeParent = target;
      continue;
    }

    const invDate = r.invoice_date?.trim() || lastDate;
    const inst = canonicalizeName("institute", r.institute?.trim() || lastInstitute);
    const cleanOpt = (s?: string) => {
      const t = (s || "").trim();
      return !t || ["-", "--", "na", "n/a", "nil", "none"].includes(t.toLowerCase()) ? "" : t;
    };
    const rawDoc = cleanOpt(r.doctor);
    const rawCase = cleanOpt(r.case_type);
    const doc = rawDoc ? canonicalizeName("doctor", rawDoc) : "";
    const caseType = rawCase ? canonicalizeName("case_type", rawCase) : "";
    const salesRep = canonicalizeName("sales_rep", r.sales_rep?.trim() || lastSalesRep);

    lastDate = invDate;
    lastInstitute = inst;
    lastSalesRep = salesRep;

    const division = inferDivision({
      explicitDivision: r.division,
      manufacturer: canonMfr,
      product: canonProduct,
      caseType,
      fallback: defaultDivision,
    });

    const paymentMode = normalizePaymentMode(r.payment_mode);
    const invoiceNo = scopedInvNo || `UNNUMBERED-${groups.length + 1}`;

    const grp: GroupedImportInvoice = {
      invoice_no: invoiceNo,
      invoice_date: invDate,
      division,
      institute_name: inst,
      doctor_name: doc,
      case_type: caseType,
      sales_rep: salesRep,
      cr_note: crNote,
      paid_amount: paidAmount,
      payment_mode: paymentMode,
      payment_date: r.payment_date?.trim() || null,
      doctor_payout: docPayout,
      doctor_payout_status: r.doctor_payout_status || (docPayout > 0 ? "pending" : "na"),
      items: [
        {
          product_name: canonProduct,
          manufacturer: canonMfr,
          qty,
          amount,
        },
      ],
    };

    groups.push(grp);
    byInvoiceNo.set(invoiceNo.toLowerCase(), grp);
    activeParent = grp;
  }

  return groups;
}

export async function importGroupedInvoices(
  groups: GroupedImportInvoice[],
  options?: {
    autoCreateMissingConfig?: boolean;
    duplicateMode?: "skip" | "update";
  }
): Promise<ImportSummaryResult> {
  const autoCreate = options?.autoCreateMissingConfig ?? true;
  const duplicateMode = options?.duplicateMode ?? "skip";

  const createdConfigs: { category: ConfigCategory; name: string }[] = [];
  const errors: string[] = [];

  // Deduplicate incoming batch by invoice_no (case-insensitive)
  const dedupedBatch = new Map<string, GroupedImportInvoice>();
  for (const g of groups) {
    const cleanNo = g.invoice_no?.trim();
    if (!cleanNo || !g.items || g.items.length === 0) continue;
    const key = cleanNo.toLowerCase();
    const prev = dedupedBatch.get(key);
    if (prev) {
      prev.items.push(...g.items);
      prev.cr_note = Number(prev.cr_note || 0) + Number(g.cr_note || 0);
      prev.paid_amount = Number(prev.paid_amount || 0) + Number(g.paid_amount || 0);
      prev.doctor_payout = Number(prev.doctor_payout || 0) + Number(g.doctor_payout || 0);
    } else {
      dedupedBatch.set(key, {
        ...g,
        invoice_no: cleanNo,
        items: [...g.items],
      });
    }
  }

  const batchList = Array.from(dedupedBatch.values());
  if (batchList.length === 0) {
    return {
      importedInvoices: 0,
      updatedInvoices: 0,
      importedItems: 0,
      skippedDuplicates: 0,
      createdConfigs,
      errors,
    };
  }

  // Load existing config_items + config_aliases + existing invoices (paginated) in parallel
  const [cfgRes, aliasList, existingInvRows] = await Promise.all([
    supabase.from("config_items").select("category, name, normalized_name, is_archived").range(0, 4999),
    listConfigAliases(),
    (async () => {
      const all: { id: string; invoice_no: string }[] = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data, error } = await supabase
          .from("invoices")
          .select("id, invoice_no")
          .range(from, from + step - 1);
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as { id: string; invoice_no: string }[];
        all.push(...rows);
        if (rows.length < step) break;
        from += step;
      }
      return all;
    })(),
  ]);

  if (cfgRes.error) throw new Error(cfgRes.error.message);

  const resolver = buildConfigResolver(
    (cfgRes.data ?? []).map((c) => ({
      category: c.category,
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
    if (sk) {
      existingStrippedMap.set(`${al.category}::${sk}`, al.canonical_name);
    }
  }

  const resolverCats = new Set<string>(["institute", "doctor", "manufacturer", "case_type"]);
  const newConfigBatch: { category: ConfigCategory; name: string; is_archived: boolean }[] = [];
  const registerConfig = (category: ConfigCategory, rawName: string): string => {
    const trimmed = rawName.trim().replace(/\s+/g, " ");
    if (!trimmed) return rawName;

    if (resolverCats.has(category)) {
      const resolved = resolveNameWithConfig(category as ResolverCategory, trimmed, resolver);
      if (resolved.matched) return resolved.value;
    }

    const canon = canonicalizeName(category, trimmed);
    if (!canon) return rawName;
    const key = `${category}::${canon.toLowerCase()}`;
    const foundExact = existingCfgMap.get(key);
    if (foundExact) return foundExact;

    const sk = stripKey(canon);
    if (sk) {
      const foundStripped = existingStrippedMap.get(`${category}::${sk}`);
      if (foundStripped) return foundStripped;
    }

    if (autoCreate) {
      existingCfgMap.set(key, canon);
      if (sk) existingStrippedMap.set(`${category}::${sk}`, canon);
      newConfigBatch.push({ category, name: canon, is_archived: false });
      createdConfigs.push({ category, name: canon });
    }
    return canon;
  };

  // Normalize all incoming groups and collect missing config items
  const normalizedGroups: GroupedImportInvoice[] = batchList.map((g) => ({
    ...g,
    institute_name: registerConfig("institute", g.institute_name),
    doctor_name: registerConfig("doctor", g.doctor_name),
    case_type: registerConfig("case_type", g.case_type),
    sales_rep: registerConfig("sales_rep", g.sales_rep),
    items: g.items.map((it) => ({
      ...it,
      product_name: registerConfig("product", it.product_name),
      manufacturer: registerConfig("manufacturer", it.manufacturer),
      qty: Math.max(1, Number(it.qty || 1)),
      amount: Math.max(0, Number(it.amount || 0)),
    })),
  }));

  if (newConfigBatch.length > 0) {
    const { error: cfgInsErr } = await supabase.from("config_items").insert(newConfigBatch);
    if (cfgInsErr && !cfgInsErr.message.toLowerCase().includes("duplicate")) {
      errors.push(`Config auto-registration warning: ${cfgInsErr.message}`);
    }
  }

  const existingByInvNo = new Map<string, { id: string; invoice_no: string }>();
  for (const inv of existingInvRows) {
    existingByInvNo.set(String(inv.invoice_no).trim().toLowerCase(), {
      id: inv.id,
      invoice_no: inv.invoice_no,
    });
  }

  interface PreparedInvoice {
    existingId?: string;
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
    items: { product_name: string; manufacturer: string; qty: number; amount: number }[];
  }

  const toInsert: PreparedInvoice[] = [];
  const toUpdate: PreparedInvoice[] = [];
  let skippedDuplicates = 0;

  for (const grp of normalizedGroups) {
    const { financialMonth } = deriveFinancialMonth(grp.invoice_date);
    const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
    const baseAmount = round2(grp.items.reduce((s, it) => s + Number(it.amount || 0), 0));
    const crNote = round2(Number(grp.cr_note || 0));
    const paidAmount = round2(Number(grp.paid_amount || 0));
    const paymentDate = paidAmount > 0 ? grp.payment_date || grp.invoice_date : grp.payment_date || null;
    const doctorPayout = Math.max(0, Number(grp.doctor_payout || 0));
    const doctorPayoutStatus: DoctorPayoutStatus =
      grp.doctor_payout_status || (doctorPayout > 0 ? "pending" : "na");

    const existing = existingByInvNo.get(grp.invoice_no.toLowerCase());
    if (existing) {
      if (duplicateMode === "skip") {
        skippedDuplicates++;
        continue;
      }
      toUpdate.push({
        existingId: existing.id,
        invoice_no: existing.invoice_no,
        invoice_date: grp.invoice_date,
        financial_month: financialMonth,
        division: grp.division,
        institute_name: grp.institute_name,
        doctor_name: grp.doctor_name,
        case_type: grp.case_type,
        sales_rep: grp.sales_rep,
        base_amount: baseAmount,
        cr_note: crNote,
        paid_amount: paidAmount,
        payment_mode: grp.payment_mode,
        payment_date: paymentDate,
        doctor_payout: doctorPayout,
        doctor_payout_status: doctorPayoutStatus,
        items: grp.items,
      });
    } else {
      toInsert.push({
        invoice_no: grp.invoice_no,
        invoice_date: grp.invoice_date,
        financial_month: financialMonth,
        division: grp.division,
        institute_name: grp.institute_name,
        doctor_name: grp.doctor_name,
        case_type: grp.case_type,
        sales_rep: grp.sales_rep,
        base_amount: baseAmount,
        cr_note: crNote,
        paid_amount: paidAmount,
        payment_mode: grp.payment_mode,
        payment_date: paymentDate,
        doctor_payout: doctorPayout,
        doctor_payout_status: doctorPayoutStatus,
        items: grp.items,
      });
    }
  }

  const savedByInvNo = new Map<string, { id: string; prepared: PreparedInvoice }>();

  // 1. Bulk upsert new invoices
  if (toInsert.length > 0) {
    const insertPayloads = toInsert.map(({ items: _items, existingId: _eid, ...row }) => row);
    const { data: insertedRows, error: insErr } = await supabase
      .from("invoices")
      .upsert(insertPayloads, { onConflict: "invoice_no" })
      .select("id, invoice_no");

    if (insErr) {
      throw new Error(`Bulk invoice insert failed: ${insErr.message}`);
    }
    const byNo = new Map(toInsert.map((p) => [p.invoice_no.toLowerCase(), p]));
    for (const r of insertedRows ?? []) {
      const prep = byNo.get(String(r.invoice_no).trim().toLowerCase());
      if (prep) savedByInvNo.set(String(r.invoice_no).trim().toLowerCase(), { id: r.id, prepared: prep });
    }
  }

  // 2. Bulk upsert updated invoices & clean old child rows
  if (toUpdate.length > 0) {
    const updatePayloads = toUpdate.map(({ items: _items, existingId, ...row }) => ({
      id: existingId!,
      ...row,
    }));
    const { data: updatedRows, error: updErr } = await supabase
      .from("invoices")
      .upsert(updatePayloads, { onConflict: "id" })
      .select("id, invoice_no");

    if (updErr) {
      throw new Error(`Bulk invoice update failed: ${updErr.message}`);
    }

    const updateIds = toUpdate.map((u) => u.existingId!);
    const [delItemsRes, delPayRes] = await Promise.all([
      supabase.from("invoice_items").delete().in("invoice_id", updateIds),
      supabase.from("invoice_payments").delete().in("invoice_id", updateIds),
    ]);
    if (delItemsRes.error) throw new Error(`Clearing old invoice items failed: ${delItemsRes.error.message}`);
    if (delPayRes.error) throw new Error(`Clearing old invoice payments failed: ${delPayRes.error.message}`);

    const byNo = new Map(toUpdate.map((p) => [p.invoice_no.toLowerCase(), p]));
    for (const r of updatedRows ?? []) {
      const prep = byNo.get(String(r.invoice_no).trim().toLowerCase());
      if (prep) savedByInvNo.set(String(r.invoice_no).trim().toLowerCase(), { id: r.id, prepared: prep });
    }
  }

  // 3. Bulk insert all invoice_items & invoice_payments in parallel
  const allItemPayloads: {
    invoice_id: string;
    product_name: string;
    manufacturer: string;
    qty: number;
    amount: number;
  }[] = [];

  const allPaymentPayloads: {
    invoice_id: string;
    payment_date: string;
    amount: number;
    payment_mode: PaymentMode;
    notes: string;
  }[] = [];

  for (const { id, prepared } of savedByInvNo.values()) {
    for (const it of prepared.items) {
      allItemPayloads.push({
        invoice_id: id,
        product_name: it.product_name,
        manufacturer: it.manufacturer,
        qty: it.qty,
        amount: it.amount,
      });
    }
    if (prepared.paid_amount > 0) {
      allPaymentPayloads.push({
        invoice_id: id,
        payment_date: prepared.payment_date || prepared.invoice_date,
        amount: prepared.paid_amount,
        payment_mode: prepared.payment_mode,
        notes: prepared.existingId
          ? "Updated from Daily Raw Sheet import"
          : "Imported from Daily Raw Sheet",
      });
    }
  }

  const childOps: PromiseLike<{ error: { message: string } | null }>[] = [];
  if (allItemPayloads.length > 0) {
    childOps.push(supabase.from("invoice_items").insert(allItemPayloads));
  }
  if (allPaymentPayloads.length > 0) {
    childOps.push(supabase.from("invoice_payments").insert(allPaymentPayloads));
  }

  if (childOps.length > 0) {
    const results = await Promise.all(childOps);
    for (const res of results) {
      if (res.error) {
        throw new Error(`Bulk line-items/payments insert failed: ${res.error.message}`);
      }
    }
  }

  return {
    importedInvoices: toInsert.length,
    updatedInvoices: toUpdate.length,
    importedItems: allItemPayloads.length,
    skippedDuplicates,
    createdConfigs,
    errors,
  };
}

export async function importSheetRows(
  rows: BulkImportRow[],
  options?: {
    autoCreateMissingConfig?: boolean;
    defaultDivision?: DivisionName;
    duplicateMode?: "skip" | "update";
  }
): Promise<ImportSummaryResult> {
  const groups = groupRawRowsToInvoices(rows, options?.defaultDivision ?? "Arthroscopy");
  return importGroupedInvoices(groups, {
    autoCreateMissingConfig: options?.autoCreateMissingConfig ?? true,
    duplicateMode: options?.duplicateMode ?? "skip",
  });
}

// --- TALLY DEBTORS & RECONCILIATION QUERIES ---

interface DbTallyRow {
  id: string;
  period_label: string;
  zone_group: string;
  tally_party_name: string;
  crm_institute_name: string | null;
  opening_balance: number | string;
  debit_billed: number | string;
  credit_collected: number | string;
  closing_balance: number | string;
  updated_at: string;
}

export async function listTallyLedgers(): Promise<TallyDebtorLedger[]> {
  const { data, error } = await supabase
    .from("tally_debtor_ledgers")
    .select("*")
    .order("zone_group", { ascending: true })
    .order("closing_balance", { ascending: false });

  if (error) throw new Error(error.message);
  return ((data ?? []) as DbTallyRow[]).map((r) => ({
    id: r.id,
    period_label: r.period_label,
    zone_group: r.zone_group,
    tally_party_name: r.tally_party_name,
    crm_institute_name: r.crm_institute_name,
    opening_balance: Number(r.opening_balance || 0),
    debit_billed: Number(r.debit_billed || 0),
    credit_collected: Number(r.credit_collected || 0),
    closing_balance: Number(r.closing_balance || 0),
    updated_at: r.updated_at,
  }));
}

export async function listPartyMappings(): Promise<PartyNameMapping[]> {
  const { data, error } = await supabase
    .from("party_name_mappings")
    .select("*")
    .order("tally_party_name", { ascending: true });

  if (error) throw new Error(error.message);
  return ((data ?? []) as PartyNameMapping[]).filter((r) => !r.tally_party_name.includes("::"));
}

const VALID_ALIAS_CATS = new Set<ResolverCategory>([
  "institute",
  "doctor",
  "manufacturer",
  "case_type",
]);

export async function listConfigAliases(): Promise<ConfigAliasRecord[]> {
  const { data, error } = await supabase
    .from("party_name_mappings")
    .select("*")
    .order("tally_party_name", { ascending: true });

  if (error) throw new Error(error.message);
  const rows = (data ?? []) as PartyNameMapping[];
  const out: ConfigAliasRecord[] = [];
  for (const r of rows) {
    if (!r.tally_party_name || !r.crm_institute_name) continue;
    const sepIdx = r.tally_party_name.indexOf("::");
    if (sepIdx > 0) {
      const cat = r.tally_party_name.slice(0, sepIdx) as ResolverCategory;
      const rawName = r.tally_party_name.slice(sepIdx + 2).trim();
      if (VALID_ALIAS_CATS.has(cat) && rawName) {
        out.push({
          id: r.id,
          category: cat,
          raw_name: rawName,
          canonical_name: r.crm_institute_name,
          created_at: r.created_at,
        });
      }
    } else {
      out.push({
        id: r.id,
        category: "institute",
        raw_name: r.tally_party_name.trim(),
        canonical_name: r.crm_institute_name,
        created_at: r.created_at,
      });
    }
  }
  return out;
}

export async function saveConfigAliases(
  aliases: { category: ResolverCategory; raw_name: string; canonical_name: string }[]
): Promise<{ savedCount: number; aliases: ConfigAliasRecord[] }> {
  if (!aliases || aliases.length === 0) {
    return { savedCount: 0, aliases: await listConfigAliases() };
  }

  const deduped = new Map<string, { tally_party_name: string; crm_institute_name: string }>();
  for (const a of aliases) {
    if (!VALID_ALIAS_CATS.has(a.category)) continue;
    const rawClean = a.raw_name.trim().replace(/\s+/g, " ");
    const canonClean = a.canonical_name.trim().replace(/\s+/g, " ");
    if (!rawClean || !canonClean) continue;
    const storageKey = a.category === "institute" ? rawClean : `${a.category}::${rawClean}`;
    deduped.set(storageKey.toLowerCase(), {
      tally_party_name: storageKey,
      crm_institute_name: canonClean,
    });
  }

  const payloads = Array.from(deduped.values());
  if (payloads.length > 0) {
    const { error } = await supabase
      .from("party_name_mappings")
      .upsert(payloads, { onConflict: "tally_party_name" });
    if (error) throw new Error(error.message);
  }

  return {
    savedCount: payloads.length,
    aliases: await listConfigAliases(),
  };
}

export interface TallyLedgerUpsertInput {
  period_label: string;
  zone_group: string;
  tally_party_name: string;
  crm_institute_name: string | null;
  opening_balance: number;
  debit_billed: number;
  credit_collected: number;
  closing_balance: number;
}

export async function upsertTallyLedgers(rows: TallyLedgerUpsertInput[]): Promise<{
  upsertedCount: number;
  mappingsSaved: number;
}> {
  if (rows.length === 0) return { upsertedCount: 0, mappingsSaved: 0 };

  const now = new Date().toISOString();
  // Deduplicate by unique key (period_label, zone_group, tally_party_name) in case same party appears twice
  const deduped = new Map<string, TallyLedgerUpsertInput>();
  for (const r of rows) {
    const cleanParty = r.tally_party_name.trim();
    const cleanZone = r.zone_group.trim();
    const cleanPeriod = r.period_label.trim();
    if (!cleanParty || !cleanZone || !cleanPeriod) continue;
    const key = `${cleanPeriod.toLowerCase()}::${cleanZone.toLowerCase()}::${cleanParty.toLowerCase()}`;
    const existing = deduped.get(key);
    if (existing) {
      existing.opening_balance += Number(r.opening_balance || 0);
      existing.debit_billed += Number(r.debit_billed || 0);
      existing.credit_collected += Number(r.credit_collected || 0);
      existing.closing_balance += Number(r.closing_balance || 0);
      if (!existing.crm_institute_name && r.crm_institute_name) {
        existing.crm_institute_name = r.crm_institute_name;
      }
    } else {
      deduped.set(key, {
        period_label: cleanPeriod,
        zone_group: cleanZone,
        tally_party_name: cleanParty,
        crm_institute_name: r.crm_institute_name?.trim() || null,
        opening_balance: Number(r.opening_balance || 0),
        debit_billed: Number(r.debit_billed || 0),
        credit_collected: Number(r.credit_collected || 0),
        closing_balance: Number(r.closing_balance || 0),
      });
    }
  }

  const payloads = Array.from(deduped.values()).map((r) => ({
    ...r,
    updated_at: now,
  }));

  const { error: upsertErr } = await supabase
    .from("tally_debtor_ledgers")
    .upsert(payloads, { onConflict: "period_label,zone_group,tally_party_name" });

  if (upsertErr) throw new Error(upsertErr.message);

  // Persist confirmed mappings in party_name_mappings
  const mappingMap = new Map<string, { tally_party_name: string; crm_institute_name: string }>();
  for (const r of payloads) {
    if (r.crm_institute_name) {
      mappingMap.set(r.tally_party_name.toLowerCase(), {
        tally_party_name: r.tally_party_name,
        crm_institute_name: r.crm_institute_name,
      });
    }
  }

  let mappingsSaved = 0;
  if (mappingMap.size > 0) {
    const mapPayloads = Array.from(mappingMap.values());
    const { error: mapErr } = await supabase
      .from("party_name_mappings")
      .upsert(mapPayloads, { onConflict: "tally_party_name" });
    if (mapErr) throw new Error(mapErr.message);
    mappingsSaved = mapPayloads.length;
  }

  return { upsertedCount: payloads.length, mappingsSaved };
}

export async function savePartyMapping(
  tallyPartyName: string,
  crmInstituteName: string | null
): Promise<{ tally_party_name: string; crm_institute_name: string | null }> {
  const cleanTally = tallyPartyName.trim();
  const cleanCrm = crmInstituteName?.trim() || null;
  if (!cleanTally) throw new Error("Tally party name is required");

  if (cleanCrm) {
    const { error: mapErr } = await supabase
      .from("party_name_mappings")
      .upsert(
        { tally_party_name: cleanTally, crm_institute_name: cleanCrm },
        { onConflict: "tally_party_name" }
      );
    if (mapErr) throw new Error(mapErr.message);
  } else {
    const { error: delErr } = await supabase
      .from("party_name_mappings")
      .delete()
      .eq("tally_party_name", cleanTally);
    if (delErr) throw new Error(delErr.message);
  }

  const { error: updErr } = await supabase
    .from("tally_debtor_ledgers")
    .update({ crm_institute_name: cleanCrm, updated_at: new Date().toISOString() })
    .eq("tally_party_name", cleanTally);

  if (updErr) throw new Error(updErr.message);

  return { tally_party_name: cleanTally, crm_institute_name: cleanCrm };
}

export async function deleteTallyLedgersByPeriod(
  periodLabel: string
): Promise<{ deletedCount: number; period_label: string }> {
  const cleanPeriod = periodLabel.trim();
  if (!cleanPeriod) throw new Error("Period label is required");

  const { data, error } = await supabase
    .from("tally_debtor_ledgers")
    .delete()
    .eq("period_label", cleanPeriod)
    .select("id");

  if (error) throw new Error(error.message);
  return {
    deletedCount: (data ?? []).length,
    period_label: cleanPeriod,
  };
}

// --- RE-TAG DIVISIONS UTILITY (Dialysis / MDL / NPWT / Bonesurg / Arthroscopy) ---

export async function retagExistingDivisions(): Promise<{
  scannedCount: number;
  updatedCount: number;
  changes: { invoice_no: string; from: DivisionName; to: DivisionName }[];
}> {
  const invoices = await listInvoices();
  const updates: { id: string; division: DivisionName; invoice_no: string; from: DivisionName }[] = [];

  for (const inv of invoices) {
    const inferred = inferDivisionFromItems(inv.items, {
      caseType: inv.case_type_name,
      fallback: inv.division,
    });
    if (inferred !== inv.division) {
      updates.push({ id: inv.id, division: inferred, invoice_no: inv.invoice_no, from: inv.division });
    }
  }

  // Group by target division for clean bulk updates
  const byTarget = new Map<DivisionName, string[]>();
  for (const u of updates) {
    if (!byTarget.has(u.division)) byTarget.set(u.division, []);
    byTarget.get(u.division)!.push(u.id);
  }

  for (const [division, ids] of byTarget.entries()) {
    for (let i = 0; i < ids.length; i += 150) {
      const slice = ids.slice(i, i + 150);
      const { error } = await supabase.from("invoices").update({ division }).in("id", slice);
      if (error) throw new Error(`Failed re-tagging division ${division}: ${error.message}`);
    }
  }

  return {
    scannedCount: invoices.length,
    updatedCount: updates.length,
    changes: updates.map((u) => ({ invoice_no: u.invoice_no, from: u.from, to: u.division })),
  };
}

// --- CLEAN POLLUTED NON-SURGICAL DOCTORS / CASE TYPES (Dialysis & MDL) ---

const SURGICAL_CASE_EXACT = new Set([
  "ACL",
  "SHOULDER",
  "MENISCUS",
  "ACL/MENISCUS",
  "MPFL",
  "DIAGNOSTIC",
  "TA",
  "ACJ",
  "ACL/PCL",
  "ACL/MCL",
  "REGENETEN",
  "ANKLE",
  "PCL",
  "MCL",
  "LCL",
  "QUARD",
  "BANKART",
  "BICEPS",
  "CUFF",
  "ROTATOR",
  "SLAP",
  "PLICA",
]);

function hasSurgicalCaseKeyword(caseType: string): boolean {
  const upper = caseType.trim().toUpperCase();
  if (!upper) return false;
  if (SURGICAL_CASE_EXACT.has(upper)) return true;
  return /\b(ACL|MENISCUS|SHOULDER|REGENETEN|ANKLE|MPFL|ACJ|PCL|DIAGNOSTIC|BANKART|ROTATOR|SLAP)\b/.test(
    upper
  );
}

function invoiceSequenceNumber(invoiceNo: string): number {
  const match = String(invoiceNo || "").match(/(\d+)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

export async function cleanNonSurgicalDoctors(): Promise<{
  scannedCount: number;
  updatedCount: number;
  byDivision: { Dialysis: number; MDL: number };
  samples: {
    invoice_no: string;
    division: DivisionName;
    cleared_doctor: string;
    cleared_case_type: string;
  }[];
}> {
  const invoices = await listInvoices();

  // Sort strictly ascending in sheet/invoice chronological order so predecessor forward-fill detection is exact
  const sorted = [...invoices].sort((a, b) => {
    const seqDiff = invoiceSequenceNumber(a.invoice_no) - invoiceSequenceNumber(b.invoice_no);
    if (seqDiff !== 0) return seqDiff;
    const dateDiff = String(a.invoice_date).localeCompare(String(b.invoice_date));
    if (dateDiff !== 0) return dateDiff;
    return String(a.invoice_no).localeCompare(String(b.invoice_no));
  });

  const toClean: {
    id: string;
    invoice_no: string;
    division: DivisionName;
    cleared_doctor: string;
    cleared_case_type: string;
  }[] = [];

  let prevOrigDoctor = "";
  let prevOrigCase = "";
  let prevWasSurgicalOrPolluted = false;

  for (const inv of sorted) {
    const curDoc = (inv.doctor_name || "").trim();
    const curCase = (inv.case_type_name || "").trim();
    const hasMeta = curDoc !== "" || curCase !== "";

    let shouldClean = false;
    if (hasMeta) {
      if (inv.division === "Dialysis") {
        shouldClean = true;
      } else if (inv.division === "MDL") {
        const matchesDefault = curDoc === "Dr S Pal" && curCase.toUpperCase() === "ACL";
        const matchesPredecessor =
          prevWasSurgicalOrPolluted &&
          curDoc !== "" &&
          curDoc.toLowerCase() === prevOrigDoctor.toLowerCase() &&
          curCase.toUpperCase() === prevOrigCase.toUpperCase();
        if (hasSurgicalCaseKeyword(curCase) || matchesDefault || matchesPredecessor) {
          shouldClean = true;
        }
      }
    }

    if (shouldClean) {
      toClean.push({
        id: inv.id,
        invoice_no: inv.invoice_no,
        division: inv.division,
        cleared_doctor: curDoc,
        cleared_case_type: curCase,
      });
    }

    prevOrigDoctor = curDoc;
    prevOrigCase = curCase;
    prevWasSurgicalOrPolluted =
      inv.division === "Arthroscopy" ||
      inv.division === "Bonesurg" ||
      inv.division === "NPWT" ||
      shouldClean;
  }

  const ids = toClean.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 150) {
    const slice = ids.slice(i, i + 150);
    const { error } = await supabase
      .from("invoices")
      .update({ doctor_name: "", case_type: "" })
      .in("id", slice);
    if (error) {
      throw new Error(`Failed clearing polluted doctors/cases: ${error.message}`);
    }
  }

  return {
    scannedCount: invoices.length,
    updatedCount: toClean.length,
    byDivision: {
      Dialysis: toClean.filter((r) => r.division === "Dialysis").length,
      MDL: toClean.filter((r) => r.division === "MDL").length,
    },
    samples: toClean.slice(0, 20).map(({ invoice_no, division, cleared_doctor, cleared_case_type }) => ({
      invoice_no,
      division,
      cleared_doctor,
      cleared_case_type,
    })),
  };
}

// --- DOCTOR PAYOUT STATUS BULK TOGGLE ---

export async function updateDoctorPayoutStatus(
  invoiceIds: string[],
  status: DoctorPayoutStatus
): Promise<{ updatedCount: number }> {
  if (invoiceIds.length === 0) return { updatedCount: 0 };
  const { error } = await supabase
    .from("invoices")
    .update({ doctor_payout_status: status })
    .in("id", invoiceIds);
  if (error) throw new Error(error.message);
  return { updatedCount: invoiceIds.length };
}

// --- DISTRIBUTOR DIRECTORY CRUD ---

export async function listDistributorDirectory(): Promise<DistributorDirectoryEntry[]> {
  const { data, error } = await supabase
    .from("distributor_directory")
    .select("*")
    .order("party_name", { ascending: true })
    .range(0, 4999);

  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    party_name: r.party_name,
    normalized_name: r.normalized_name,
    party_type: r.party_type || "Institute",
    division: r.division,
    zone: r.zone,
    region: r.region,
    poc_name: r.poc_name,
    poc_phone: r.poc_phone,
    credit_days: Number(r.credit_days ?? 30),
    opening_balance_apr26: Number(r.opening_balance_apr26 ?? 0),
    updated_at: r.updated_at,
  }));
}

export interface DistributorDirectoryInput {
  party_name: string;
  party_type?: string;
  division?: string | null;
  zone?: string | null;
  region?: string | null;
  poc_name?: string | null;
  poc_phone?: string | null;
  credit_days?: number;
  opening_balance_apr26?: number;
}

export async function upsertDistributorDirectory(
  items: DistributorDirectoryInput[]
): Promise<{ upsertedCount: number }> {
  if (items.length === 0) return { upsertedCount: 0 };
  const now = new Date().toISOString();

  // Deduplicate by normalized party_name within batch
  const deduped = new Map<string, DistributorDirectoryInput>();
  for (const it of items) {
    const cleanName = it.party_name?.trim().replace(/\s+/g, " ");
    if (!cleanName) continue;
    deduped.set(cleanName.toLowerCase(), {
      party_name: cleanName,
      party_type: it.party_type?.trim() || "Institute",
      division: it.division?.trim() || null,
      zone: it.zone?.trim() || null,
      region: it.region?.trim() || null,
      poc_name: it.poc_name?.trim() || null,
      poc_phone: it.poc_phone?.trim() || null,
      credit_days: Math.max(0, Number(it.credit_days ?? 30)),
      opening_balance_apr26: Number(it.opening_balance_apr26 ?? 0),
    });
  }

  const list = Array.from(deduped.values());
  if (list.length === 0) return { upsertedCount: 0 };

  const existing = await listDistributorDirectory();
  const byNorm = new Map(existing.map((e) => [e.party_name.trim().toLowerCase(), e.id]));

  const toInsert = [];
  const toUpdate = [];
  for (const row of list) {
    const existingId = byNorm.get(row.party_name.toLowerCase());
    if (existingId) {
      toUpdate.push({ id: existingId, ...row, updated_at: now });
    } else {
      toInsert.push({ ...row, updated_at: now });
    }
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("distributor_directory").insert(toInsert);
    if (error) throw new Error(error.message);
  }
  if (toUpdate.length > 0) {
    const { error } = await supabase
      .from("distributor_directory")
      .upsert(toUpdate, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }

  return { upsertedCount: list.length };
}

export async function updateDistributorDirectoryById(
  id: string,
  input: Partial<DistributorDirectoryInput>
): Promise<DistributorDirectoryEntry> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.party_name !== undefined) payload.party_name = input.party_name.trim();
  if (input.party_type !== undefined) payload.party_type = input.party_type.trim() || "Institute";
  if (input.division !== undefined) payload.division = input.division?.trim() || null;
  if (input.zone !== undefined) payload.zone = input.zone?.trim() || null;
  if (input.region !== undefined) payload.region = input.region?.trim() || null;
  if (input.poc_name !== undefined) payload.poc_name = input.poc_name?.trim() || null;
  if (input.poc_phone !== undefined) payload.poc_phone = input.poc_phone?.trim() || null;
  if (input.credit_days !== undefined) payload.credit_days = Math.max(0, Number(input.credit_days));
  if (input.opening_balance_apr26 !== undefined) {
    payload.opening_balance_apr26 = Number(input.opening_balance_apr26);
  }

  const { data, error } = await supabase
    .from("distributor_directory")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();

  if (error || !data) throw new Error(error?.message || "Distributor entry not found");
  return {
    id: data.id,
    party_name: data.party_name,
    normalized_name: data.normalized_name,
    party_type: data.party_type || "Institute",
    division: data.division,
    zone: data.zone,
    region: data.region,
    poc_name: data.poc_name,
    poc_phone: data.poc_phone,
    credit_days: Number(data.credit_days ?? 30),
    opening_balance_apr26: Number(data.opening_balance_apr26 ?? 0),
    updated_at: data.updated_at,
  };
}

export async function deleteDistributorDirectoryById(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("distributor_directory")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

// --- UNIFIED PARTY LEDGER ENTRIES ---

export async function listPartyLedgerEntries(partyName?: string): Promise<PartyLedgerEntryRecord[]> {
  let query = supabase
    .from("party_ledger_entries")
    .select("*")
    .order("entry_date", { ascending: true })
    .order("created_at", { ascending: true })
    .range(0, 4999);

  if (partyName) {
    query = query.ilike("party_name", partyName.trim());
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    party_name: r.party_name,
    entry_date: r.entry_date,
    voucher_type: r.voucher_type as PartyLedgerVoucherType,
    voucher_ref: r.voucher_ref,
    narration: r.narration,
    debit_amount: Number(r.debit_amount || 0),
    credit_amount: Number(r.credit_amount || 0),
    payment_mode: r.payment_mode,
    created_at: r.created_at,
  }));
}

export async function createPartyLedgerEntry(input: {
  party_name: string;
  entry_date: string;
  voucher_type: PartyLedgerVoucherType;
  voucher_ref?: string | null;
  narration?: string | null;
  debit_amount?: number;
  credit_amount?: number;
  payment_mode?: string | null;
}): Promise<PartyLedgerEntryRecord> {
  const cleanParty = input.party_name?.trim();
  if (!cleanParty) throw new Error("Party name is required");
  if (!input.entry_date) throw new Error("Entry date is required");

  const debit = Math.max(0, Number(input.debit_amount || 0));
  const credit = Math.max(0, Number(input.credit_amount || 0));
  if (debit <= 0 && credit <= 0) {
    throw new Error("Enter a debit or credit amount greater than 0");
  }

  const { data, error } = await supabase
    .from("party_ledger_entries")
    .insert({
      party_name: cleanParty,
      entry_date: input.entry_date,
      voucher_type: input.voucher_type,
      voucher_ref: input.voucher_ref?.trim() || null,
      narration: input.narration?.trim() || null,
      debit_amount: debit,
      credit_amount: credit,
      payment_mode: input.payment_mode?.trim() || null,
    })
    .select("*")
    .single();

  if (error || !data) throw new Error(error?.message || "Failed to save ledger entry");
  return {
    id: data.id,
    party_name: data.party_name,
    entry_date: data.entry_date,
    voucher_type: data.voucher_type as PartyLedgerVoucherType,
    voucher_ref: data.voucher_ref,
    narration: data.narration,
    debit_amount: Number(data.debit_amount || 0),
    credit_amount: Number(data.credit_amount || 0),
    payment_mode: data.payment_mode,
    created_at: data.created_at,
  };
}

export async function deletePartyLedgerEntry(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("party_ledger_entries")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

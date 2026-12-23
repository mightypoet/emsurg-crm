"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X, CheckCircle2, Calculator } from "lucide-react";
import { deriveFinancialMonth, DIVISIONS, formatINR, PAYMENT_MODES } from "@/lib/format";
import { ConfigItem, DivisionName, DoctorPayoutStatus, InvoiceInput, InvoiceRecord, PaymentMode } from "@/lib/types";
import { SearchableSelect, SelectOption } from "./SearchableSelect";

interface LineItemDraft {
  key: string;
  product_name: string;
  manufacturer: string;
  qty: number;
  amount: number;
}

interface InvoiceFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  configItems: ConfigItem[];
  editingInvoice?: InvoiceRecord | null;
  suggestedInvoiceNo?: string;
}

export function InvoiceFormModal({
  open,
  onClose,
  onSaved,
  configItems,
  editingInvoice,
  suggestedInvoiceNo = "EMS/26-27/034",
}: InvoiceFormModalProps) {
  const [invoiceNo, setInvoiceNo] = useState(suggestedInvoiceNo);
  const [invoiceDate, setInvoiceDate] = useState("2026-12-10");
  const [division, setDivision] = useState<DivisionName>("Arthroscopy");
  const [instituteName, setInstituteName] = useState<string>("");
  const [doctorName, setDoctorName] = useState<string>("");
  const [caseType, setCaseType] = useState<string>("");
  const [salesRep, setSalesRep] = useState<string>("");
  const [crNote, setCrNote] = useState<number>(0);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("Credit");
  const [paymentDate, setPaymentDate] = useState<string>("");
  const [doctorPayout, setDoctorPayout] = useState<number>(0);
  const [doctorPayoutStatus, setDoctorPayoutStatus] = useState<DoctorPayoutStatus>("na");
  const [items, setItems] = useState<LineItemDraft[]>([
    { key: "row-1", product_name: "", manufacturer: "", qty: 1, amount: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingInvoice) {
      setInvoiceNo(editingInvoice.invoice_no);
      setInvoiceDate(editingInvoice.invoice_date);
      setDivision(editingInvoice.division);
      setInstituteName(editingInvoice.institute_name);
      setDoctorName(editingInvoice.doctor_name);
      setCaseType(editingInvoice.case_type_name);
      setSalesRep(editingInvoice.sales_rep_name);
      setCrNote(editingInvoice.cr_note);
      setPaidAmount(editingInvoice.paid_amount);
      setPaymentMode(editingInvoice.payment_mode);
      setPaymentDate(editingInvoice.payment_date || "");
      setDoctorPayout(editingInvoice.doctor_payout || 0);
      setDoctorPayoutStatus(editingInvoice.doctor_payout_status || "na");
      setItems(
        editingInvoice.items.map((it, idx) => ({
          key: `edit-${it.id ?? idx}`,
          product_name: it.product_name,
          manufacturer: it.manufacturer,
          qty: it.qty,
          amount: it.amount,
        }))
      );
    } else {
      setInvoiceNo(suggestedInvoiceNo);
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setDivision("Arthroscopy");
      setInstituteName("");
      setDoctorName("");
      setCaseType("");
      setSalesRep("");
      setCrNote(0);
      setPaidAmount(0);
      setPaymentMode("Credit");
      setPaymentDate("");
      setDoctorPayout(0);
      setDoctorPayoutStatus("na");
      setItems([{ key: `row-${Date.now()}`, product_name: "", manufacturer: "", qty: 1, amount: 0 }]);
    }
  }, [open, editingInvoice, suggestedInvoiceNo]);

  const byCategory = useMemo(() => {
    const map: Record<string, ConfigItem[]> = {
      institute: [],
      doctor: [],
      product: [],
      manufacturer: [],
      case_type: [],
      sales_rep: [],
    };
    for (const c of configItems) {
      if (c.is_active === 1 && map[c.category]) {
        map[c.category].push(c);
      }
    }
    return map;
  }, [configItems]);

  const toOptions = (list: ConfigItem[]): SelectOption[] =>
    list.map((c) => {
      let sublabel: string | undefined;
      if (c.meta) {
        try {
          const parsed = JSON.parse(c.meta);
          sublabel = [parsed.city, parsed.type, parsed.specialty, parsed.division, parsed.defaultManufacturer]
            .filter(Boolean)
            .join(" • ");
        } catch {
          sublabel = c.meta;
        }
      }
      return { value: c.name, label: c.name, sublabel };
    });

  const instituteOptions = useMemo(() => toOptions(byCategory.institute), [byCategory]);
  const doctorOptions = useMemo(() => toOptions(byCategory.doctor), [byCategory]);
  const productOptions = useMemo(() => toOptions(byCategory.product), [byCategory]);
  const manufacturerOptions = useMemo(() => toOptions(byCategory.manufacturer), [byCategory]);
  const caseTypeOptions = useMemo(() => toOptions(byCategory.case_type), [byCategory]);
  const salesRepOptions = useMemo(() => toOptions(byCategory.sales_rep), [byCategory]);

  const { financialMonth } = useMemo(() => deriveFinancialMonth(invoiceDate), [invoiceDate]);

  const baseAmount = useMemo(
    () => items.reduce((sum, it) => sum + Number(it.amount || 0), 0),
    [items]
  );
  const totalQty = useMemo(
    () => items.reduce((sum, it) => sum + Number(it.qty || 0), 0),
    [items]
  );
  const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const netTotal = round2(baseAmount - Number(crNote || 0));
  const pendingDue = round2(netTotal - Number(paidAmount || 0));

  const addRow = () => {
    setItems((prev) => [
      ...prev,
      { key: `row-${Date.now()}-${prev.length}`, product_name: "", manufacturer: "", qty: 1, amount: 0 },
    ]);
  };

  const removeRow = (key: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const handleProductChange = (key: string, prodName: string) => {
    const prod = byCategory.product.find((p) => p.name === prodName);
    let defaultMfr = "";
    if (prod?.meta) {
      try {
        const parsed = JSON.parse(prod.meta);
        if (parsed.defaultManufacturer) {
          defaultMfr = String(parsed.defaultManufacturer);
        }
      } catch {
        // ignore invalid meta
      }
    }
    setItems((prev) =>
      prev.map((row) =>
        row.key === key
          ? {
              ...row,
              product_name: prodName,
              manufacturer: row.manufacturer || defaultMfr,
            }
          : row
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const requiresClinicalDetails =
      division === "Arthroscopy" || division === "Bonesurg" || division === "NPWT";
    if (
      !invoiceNo.trim() ||
      !invoiceDate ||
      !instituteName ||
      !salesRep ||
      (requiresClinicalDetails && (!doctorName || !caseType))
    ) {
      setError(
        requiresClinicalDetails
          ? "Please complete all required Invoice Header fields from the Master Config Lists."
          : "Please complete Invoice No, Date, Institute, and Sales Rep (Doctor & Case Type are optional for Dialysis/MDL)."
      );
      return;
    }

    const invalidLine = items.find((it) => !it.product_name || !it.manufacturer || it.qty <= 0 || it.amount < 0);
    if (invalidLine) {
      setError("Every line item must have a Product, Manufacturer, Quantity ≥ 1, and valid Amount.");
      return;
    }

    const payload: InvoiceInput = {
      invoice_no: invoiceNo.trim(),
      invoice_date: invoiceDate,
      division,
      institute_name: instituteName,
      doctor_name: doctorName,
      case_type: caseType,
      sales_rep: salesRep,
      cr_note: Number(crNote || 0),
      paid_amount: Number(paidAmount || 0),
      payment_mode: paymentMode,
      payment_date: paymentDate || null,
      doctor_payout: Number(doctorPayout || 0),
      doctor_payout_status: Number(doctorPayout || 0) > 0 ? (doctorPayoutStatus === "na" ? "pending" : doctorPayoutStatus) : "na",
      items: items.map((it) => ({
        product_name: it.product_name,
        manufacturer: it.manufacturer,
        qty: Number(it.qty),
        amount: Number(it.amount),
      })),
    };

    setSaving(true);
    try {
      const url = editingInvoice ? `/api/invoices/${editingInvoice.id}` : "/api/invoices";
      const method = editingInvoice ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save invoice");
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save invoice");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4 lg:p-6 overflow-hidden">
      <div className="bg-white w-full h-[100dvh] sm:h-auto sm:max-h-[94vh] sm:max-w-5xl rounded-none sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Sticky Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
              {editingInvoice ? `Edit Surgical Invoice — ${editingInvoice.invoice_no}` : "New Surgical Entry / Invoice"}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              Structured parent invoice with multi-item surgical implants & real-time INR calculations
            </p>
          </div>
          <button
            type="button"
            aria-label="Close invoice modal"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="overflow-y-auto p-4 sm:p-6 space-y-5 flex-1">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                {error}
              </div>
            )}

            {/* Section 1: Invoice Header */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  1. Surgical Invoice Header
                </h3>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                  Month: {financialMonth}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    required
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Invoice No <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    placeholder="e.g. EMS/26-27/034"
                    required
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Division <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={division}
                    onChange={(e) => setDivision(e.target.value as DivisionName)}
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-teal-600"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <SearchableSelect
                  label="Case Type"
                  required={division === "Arthroscopy" || division === "Bonesurg" || division === "NPWT"}
                  options={caseTypeOptions}
                  value={caseType}
                  onChange={(v) => setCaseType(String(v))}
                  placeholder="ACL, REGENETEN, Shoulder..."
                />

                <SearchableSelect
                  label="Institute / Hospital"
                  required
                  options={instituteOptions}
                  value={instituteName}
                  onChange={(v) => setInstituteName(String(v))}
                  placeholder="Search standardized hospital..."
                  className="sm:col-span-2"
                />

                <SearchableSelect
                  label="Doctor Name"
                  required={division === "Arthroscopy" || division === "Bonesurg" || division === "NPWT"}
                  options={doctorOptions}
                  value={doctorName}
                  onChange={(v) => setDoctorName(String(v))}
                  placeholder="Search surgeon (optional for Dialysis/MDL)..."
                />

                <SearchableSelect
                  label="Sales Rep / Person"
                  required
                  options={salesRepOptions}
                  value={salesRep}
                  onChange={(v) => setSalesRep(String(v))}
                  placeholder="Select sales rep..."
                />
              </div>
            </div>

            {/* Section 2: Dynamic Line Items */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    2. Product Line Items ({items.length} items • {totalQty} total units)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Add every implant/consumable billed on this invoice.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addRow}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors cursor-pointer w-full sm:w-auto"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Product Row
                </button>
              </div>

              <div className="p-3 space-y-3 md:space-y-2.5 md:divide-y md:divide-slate-100 bg-white">
                {items.map((row, idx) => (
                  <div
                    key={row.key}
                    className="rounded-xl border border-slate-200 p-3 bg-slate-50/40 md:border-0 md:rounded-none md:p-0 md:bg-transparent grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end md:pt-2.5 md:first:pt-0"
                  >
                    <div className="flex items-center justify-between md:hidden text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 pb-1.5 mb-0.5">
                      <span>Line Item #{idx + 1}</span>
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => removeRow(row.key)}
                        className="inline-flex items-center gap-1 text-rose-600 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>

                    <div className="md:col-span-5">
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${idx > 0 ? "md:hidden" : ""}`}>
                        Product Name <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        size="sm"
                        required
                        options={productOptions}
                        value={row.product_name}
                        onChange={(v) => handleProductChange(row.key, String(v))}
                        placeholder="Select product..."
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className={`block text-xs font-semibold text-slate-700 mb-1 ${idx > 0 ? "md:hidden" : ""}`}>
                        Manufacturer <span className="text-rose-500">*</span>
                      </label>
                      <SearchableSelect
                        size="sm"
                        required
                        options={manufacturerOptions}
                        value={row.manufacturer}
                        onChange={(v) =>
                          setItems((prev) =>
                            prev.map((r) =>
                              r.key === row.key ? { ...r, manufacturer: String(v) } : r
                            )
                          )
                        }
                        placeholder="Manufacturer..."
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 md:contents">
                      <div className="md:col-span-1">
                        <label className={`block text-xs font-semibold text-slate-700 mb-1 ${idx > 0 ? "md:hidden" : ""}`}>
                          QTY
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((r) =>
                                r.key === row.key ? { ...r, qty: Math.max(1, Number(e.target.value)) } : r
                              )
                            )
                          }
                          className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className={`block text-xs font-semibold text-slate-700 mb-1 ${idx > 0 ? "md:hidden" : ""}`}>
                          Amount (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={row.amount}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((r) =>
                                r.key === row.key ? { ...r, amount: Math.max(0, Number(e.target.value)) } : r
                              )
                            )
                          }
                          className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
                        />
                      </div>
                    </div>
                    <div className="hidden md:flex md:col-span-1 justify-end">
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => removeRow(row.key)}
                        title="Remove line item"
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section 3: Financials & Payment */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-teal-600" />
                  3. Financials & Payment Settlement
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setPaidAmount(netTotal);
                    if (paymentMode === "Credit") setPaymentMode("NEFT");
                    if (!paymentDate) setPaymentDate(invoiceDate);
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Fully Paid ({formatINR(netTotal)})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="min-w-0 bg-white rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] font-medium text-slate-500">Base Amount</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                    {formatINR(baseAmount)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Credit Note (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={crNote}
                    onChange={(e) => setCrNote(Math.max(0, Number(e.target.value)))}
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div className="min-w-0 bg-teal-50/80 rounded-lg border border-teal-200 p-2.5">
                  <div className="text-[11px] font-semibold text-teal-700">Net Total</div>
                  <div className="text-base font-bold text-teal-900 tabular-nums mt-0.5 truncate">
                    {formatINR(netTotal)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Paid Amount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Number(e.target.value || 0))}
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div
                  className={`min-w-0 rounded-lg border p-2.5 ${
                    pendingDue > 0
                      ? "bg-rose-50/80 border-rose-200"
                      : "bg-emerald-50/80 border-emerald-200"
                  }`}
                >
                  <div
                    className={`text-[11px] font-semibold ${
                      pendingDue > 0 ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    Pending Due
                  </div>
                  <div
                    className={`text-base font-bold tabular-nums mt-0.5 truncate ${
                      pendingDue > 0 ? "text-rose-900" : "text-emerald-900"
                    }`}
                  >
                    {formatINR(pendingDue)}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-teal-600"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Doctor Payout (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={doctorPayout}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value));
                      setDoctorPayout(val);
                      if (val > 0 && doctorPayoutStatus === "na") setDoctorPayoutStatus("pending");
                      if (val === 0) setDoctorPayoutStatus("na");
                    }}
                    className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Status</label>
                  <select
                    value={doctorPayoutStatus}
                    onChange={(e) => setDoctorPayoutStatus(e.target.value as DoctorPayoutStatus)}
                    className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900 focus:outline-none focus:border-teal-600"
                  >
                    <option value="na">N/A (No Payout)</option>
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <div className="w-full min-h-[40px] sm:h-9 px-3 py-1.5 rounded-lg border border-slate-200 bg-white flex items-center text-[11px] text-slate-500">
                    Use <strong className="mx-1 text-slate-700">Pay</strong> in Register for part-receipts.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="px-4 sm:px-6 py-3.5 flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] sm:min-h-0 px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm cursor-pointer"
            >
              {saving ? "Saving Invoice..." : editingInvoice ? "Update Invoice" : "Save Surgical Invoice"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

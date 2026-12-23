"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  IndianRupee,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { DIVISIONS, downloadCSV, formatDateIN, formatINR, FY_MONTHS } from "@/lib/format";
import { InvoiceRecord } from "@/lib/types";

interface SalesRegisterViewProps {
  invoices: InvoiceRecord[];
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  onNewInvoice: () => void;
  onEditInvoice: (invoice: InvoiceRecord) => void;
  onOpenPayment: (invoice: InvoiceRecord) => void;
  onDeleteInvoice: (invoice: InvoiceRecord) => void;
  onOpenInstituteLedger?: (instituteId: string) => void;
}

export function SalesRegisterView({
  invoices,
  selectedMonth,
  onSelectMonth,
  onNewInvoice,
  onEditInvoice,
  onOpenPayment,
  onDeleteInvoice,
  onOpenInstituteLedger,
}: SalesRegisterViewProps) {
  const [search, setSearch] = useState("");
  const [divisionFilter, setDivisionFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PAID" | "DUE">("ALL");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const monthCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const inv of invoices) {
      counts.set(inv.month_key, (counts.get(inv.month_key) ?? 0) + 1);
    }
    return counts;
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (selectedMonth !== "ALL" && inv.month_key !== selectedMonth) return false;
      if (divisionFilter !== "ALL" && inv.division !== divisionFilter) return false;
      if (statusFilter === "PAID" && inv.pending_due > 0) return false;
      if (statusFilter === "DUE" && inv.pending_due <= 0) return false;
      if (q) {
        const hitHeader =
          inv.invoice_no.toLowerCase().includes(q) ||
          inv.institute_name.toLowerCase().includes(q) ||
          inv.doctor_name.toLowerCase().includes(q) ||
          inv.case_type_name.toLowerCase().includes(q) ||
          inv.sales_rep_name.toLowerCase().includes(q);
        const hitItem = inv.items.some(
          (it) =>
            (it.product_name || "").toLowerCase().includes(q) ||
            (it.manufacturer_name || "").toLowerCase().includes(q)
        );
        if (!hitHeader && !hitItem) return false;
      }
      return true;
    });
  }, [invoices, selectedMonth, divisionFilter, statusFilter, search]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, inv) => {
        acc.base += inv.base_amount;
        acc.cr += inv.cr_note;
        acc.net += inv.net_total;
        acc.paid += inv.paid_amount;
        acc.due += inv.pending_due;
        acc.qty += inv.items.reduce((s, it) => s + it.qty, 0);
        return acc;
      },
      { base: 0, cr: 0, net: 0, paid: 0, due: 0, qty: 0 }
    );
  }, [filtered]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = () => {
    const headers = [
      "Date",
      "Invoice No",
      "Financial Month",
      "Division",
      "Institute",
      "Doctor",
      "Case Type",
      "Sales Rep",
      "Products",
      "Total QTY",
      "Base Amount",
      "Cr Note",
      "Net Total",
      "Paid Amount",
      "Pending Due",
      "Payment Mode",
      "Payment Date",
    ];
    const rows = filtered.map((inv) => [
      inv.invoice_date,
      inv.invoice_no,
      inv.financial_month,
      inv.division,
      inv.institute_name,
      inv.doctor_name,
      inv.case_type_name,
      inv.sales_rep_name,
      inv.items.map((it) => `${it.product_name} (${it.manufacturer_name}) x${it.qty}`).join("; "),
      inv.items.reduce((s, it) => s + it.qty, 0),
      inv.base_amount,
      inv.cr_note,
      inv.net_total,
      inv.paid_amount,
      inv.pending_due,
      inv.payment_mode,
      inv.payment_date || "",
    ]);
    downloadCSV(`EMSURG_Sales_Register_${selectedMonth}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Daily Sales & Invoice Register
          </h1>
          <p className="text-sm text-slate-500">
            Replaces monthly Google Sheet tabs with structured multi-item surgical invoices
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" /> Export CSV
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Surgical Entry / Invoice
          </button>
        </div>
      </div>

      {/* Month Tabs replacing Sheet Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => onSelectMonth("ALL")}
          className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            selectedMonth === "ALL"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          All FY ({invoices.length})
        </button>
        {FY_MONTHS.map((m) => {
          const cnt = monthCounts.get(m.monthKey) ?? 0;
          const active = selectedMonth === m.monthKey;
          return (
            <button
              key={m.monthKey}
              type="button"
              onClick={() => onSelectMonth(m.monthKey)}
              className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "bg-teal-600 text-white shadow-2xs"
                  : cnt > 0
                  ? "text-slate-700 hover:bg-slate-100"
                  : "text-slate-400 hover:bg-slate-50"
              }`}
            >
              {m.shortLabel} {cnt > 0 && <span className="opacity-80">({cnt})</span>}
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Invoice No, Hospital, Doctor, Product, Case Type, or Sales Rep..."
            className="w-full min-h-[44px] sm:min-h-0 h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-sm sm:text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            className="min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Divisions</option>
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "PAID" | "DUE")}
            className="min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Payment Status</option>
            <option value="DUE">Pending Dues Only</option>
            <option value="PAID">Fully Paid Only</option>
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        <div className="min-w-0 bg-white rounded-lg border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500 font-medium truncate">Filtered Invoices</div>
          <div className="text-base sm:text-lg font-bold text-slate-900 tabular-nums truncate">
            {filtered.length} <span className="text-xs font-normal text-slate-500">({totals.qty} units)</span>
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-lg border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500 font-medium truncate">Base / Cr Note</div>
          <div title={formatINR(totals.base)} className="text-base sm:text-lg font-bold text-slate-900 tabular-nums truncate">
            {formatINR(totals.base)}
            {totals.cr > 0 && <span className="text-xs text-amber-700 ml-1">(-{formatINR(totals.cr, true)})</span>}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-lg border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500 font-medium truncate">Net Billed</div>
          <div title={formatINR(totals.net)} className="text-base sm:text-lg font-bold text-teal-800 tabular-nums truncate">{formatINR(totals.net)}</div>
        </div>
        <div className="min-w-0 bg-white rounded-lg border border-slate-200 px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500 font-medium truncate">Collected</div>
          <div title={formatINR(totals.paid)} className="text-base sm:text-lg font-bold text-emerald-700 tabular-nums truncate">{formatINR(totals.paid)}</div>
        </div>
        <div className="min-w-0 bg-white rounded-lg border border-slate-200 px-3.5 py-2.5 sm:col-span-2 lg:col-span-4 xl:col-span-1">
          <div className="text-[11px] text-slate-500 font-medium truncate">Pending Due</div>
          <div title={formatINR(totals.due)} className="text-base sm:text-lg font-bold text-rose-700 tabular-nums truncate">{formatINR(totals.due)}</div>
        </div>
      </div>

      {/* Main Register Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-2 w-8" />
                <th className="py-3 px-3 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Date & Inv No</th>
                <th className="py-3 px-3 whitespace-nowrap">Division / Case</th>
                <th className="py-3 px-3 whitespace-nowrap">Institute & Doctor</th>
                <th className="py-3 px-3 whitespace-nowrap">Line Items</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Net Total (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Paid (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Due (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    No surgical invoices match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const isExpanded = expandedIds.has(inv.id);
                  const totalUnits = inv.items.reduce((s, it) => s + it.qty, 0);
                  return (
                    <React.Fragment key={inv.id}>
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-2 align-top">
                          <button
                            type="button"
                            onClick={() => toggleExpand(inv.id)}
                            title="Expand line items"
                            className="p-1.5 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 align-top sticky left-0 bg-white z-10 whitespace-nowrap">
                          <div className="font-bold text-slate-900">{inv.invoice_no}</div>
                          <div className="text-slate-500 tabular-nums mt-0.5">
                            {formatDateIN(inv.invoice_date)}
                          </div>
                          <div className="text-[10px] text-slate-400">{inv.sales_rep_name}</div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              inv.division === "Arthroscopy"
                                ? "bg-teal-50 text-teal-800"
                                : inv.division === "Bonesurg"
                                ? "bg-sky-50 text-sky-800"
                                : inv.division === "NPWT"
                                ? "bg-amber-50 text-amber-800"
                                : inv.division === "Dialysis"
                                ? "bg-violet-50 text-violet-800"
                                : inv.division === "MDL"
                                ? "bg-rose-50 text-rose-800"
                                : inv.division === "Spine"
                                ? "bg-indigo-50 text-indigo-800"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {inv.division}
                          </span>
                          <div className="font-semibold text-slate-800 mt-1">{inv.case_type_name}</div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {onOpenInstituteLedger ? (
                            <button
                              type="button"
                              onClick={() => onOpenInstituteLedger(inv.institute_id)}
                              className="font-semibold text-slate-900 hover:text-teal-700 hover:underline text-left cursor-pointer"
                            >
                              {inv.institute_name}
                            </button>
                          ) : (
                            <div className="font-semibold text-slate-900">{inv.institute_name}</div>
                          )}
                          <div className="text-slate-600 mt-0.5">{inv.doctor_name}</div>
                        </td>
                        <td className="py-3 px-3 align-top max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => toggleExpand(inv.id)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-semibold text-teal-700 group-hover:underline">
                              {inv.items.length} {inv.items.length === 1 ? "item" : "items"} • {totalUnits} units
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[240px] mt-0.5">
                              {inv.items.map((it) => it.product_name).join(", ")}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                          <div className="font-bold text-slate-900">{formatINR(inv.net_total)}</div>
                          {inv.cr_note > 0 && (
                            <div className="text-[10px] text-amber-700">Cr Note: -{formatINR(inv.cr_note)}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-emerald-700">{formatINR(inv.paid_amount)}</div>
                          <div className="text-[10px] text-slate-400">
                            {inv.payment_mode}
                            {inv.payment_date ? ` • ${formatDateIN(inv.payment_date)}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                          {inv.pending_due > 0.5 ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
                              {formatINR(inv.pending_due)}
                            </span>
                          ) : inv.pending_due < -0.5 ? (
                            <span
                              title="Credit / Overpayment Adjustment"
                              className="inline-flex px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 font-bold"
                            >
                              {formatINR(inv.pending_due)}
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                              Settled
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {inv.pending_due > 0.5 && (
                              <button
                                type="button"
                                onClick={() => onOpenPayment(inv)}
                                title="Log Partial/Full Payment"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-800 font-semibold cursor-pointer"
                              >
                                <IndianRupee className="w-3 h-3" /> Pay
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditInvoice(inv)}
                              title="Edit Invoice"
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteInvoice(inv)}
                              title="Delete Invoice"
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={9} className="px-6 py-3">
                            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-slate-100 text-slate-600 text-[11px] uppercase">
                                    <th className="py-2 px-3 text-left">#</th>
                                    <th className="py-2 px-3 text-left">Product Name</th>
                                    <th className="py-2 px-3 text-left">Manufacturer</th>
                                    <th className="py-2 px-3 text-right">QTY</th>
                                    <th className="py-2 px-3 text-right">Amount (₹)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {inv.items.map((it, idx) => (
                                    <tr key={it.id ?? idx}>
                                      <td className="py-2 px-3 text-slate-400">{idx + 1}</td>
                                      <td className="py-2 px-3 font-medium text-slate-900">{it.product_name}</td>
                                      <td className="py-2 px-3 text-slate-600">{it.manufacturer_name}</td>
                                      <td className="py-2 px-3 text-right font-semibold tabular-nums">{it.qty}</td>
                                      <td className="py-2 px-3 text-right font-semibold tabular-nums">
                                        {formatINR(it.amount)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useMemo } from "react";
import {
  TrendingUp,
  IndianRupee,
  AlertCircle,
  Percent,
  Plus,
  Download,
  Printer,
  FileSpreadsheet,
  FileUp,
  Database,
  Stethoscope,
} from "lucide-react";
import { computeExecutiveSummary } from "@/lib/analytics";
import { downloadCSV, formatINR, formatPercent } from "@/lib/format";
import { DivisionName, InvoiceRecord } from "@/lib/types";
import { DivisionSplitChart, MonthlyRevenueCollectionChart } from "../Charts";

interface ExecutiveDashboardViewProps {
  invoices: InvoiceRecord[];
  onNewInvoice: () => void;
  onUploadRawSheet?: () => void;
  onSeedSampleData?: () => Promise<void>;
  seeding?: boolean;
  onNavigateDivision: (division: DivisionName) => void;
  onNavigateMonth: (monthKey: string) => void;
}

export function ExecutiveDashboardView({
  invoices,
  onNewInvoice,
  onUploadRawSheet,
  onSeedSampleData,
  seeding = false,
  onNavigateDivision,
  onNavigateMonth,
}: ExecutiveDashboardViewProps) {
  const summary = useMemo(() => computeExecutiveSummary(invoices), [invoices]);

  const handleExportCSV = () => {
    const headers = [
      "Financial Month",
      "Cases",
      "Units Sold",
      "Base Amount (INR)",
      "Credit Note (INR)",
      "Net Billed (INR)",
      "Collected (INR)",
      "Pending Due (INR)",
      "Doctor Payout (INR)",
      "Collection Efficiency (%)",
    ];
    const rows = summary.monthly.map((m) => [
      m.financialMonth,
      m.invoiceCount,
      m.unitsSold,
      m.baseAmount,
      m.crNote,
      m.billed,
      m.collected,
      m.due,
      m.doctorPayout,
      m.efficiency.toFixed(1),
    ]);
    rows.push([
      "FY 2026-27 TOTAL",
      summary.invoiceCount,
      summary.unitsSold,
      summary.baseAmount,
      summary.crNote,
      summary.billed,
      summary.collected,
      summary.due,
      summary.doctorPayout,
      summary.efficiency.toFixed(1),
    ]);
    downloadCSV("EMSURG_FY26-27_Executive_Summary.csv", headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Executive Dashboard</h1>
          <p className="text-sm text-slate-500">
            FY 2026–27 Surgical Billing, Collections & Division Performance • Emsurg Healthcare (India) Pvt. Ltd.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          {invoices.length === 0 && onSeedSampleData && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-xs font-semibold text-teal-800 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              {seeding ? "Seeding Sample Data..." : "Seed Sample Data"}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-slate-500" /> Print Report
          </button>
          {onUploadRawSheet && (
            <button
              type="button"
              onClick={onUploadRawSheet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-900 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <FileUp className="w-4 h-4" /> Upload Daily Raw Sheet
            </button>
          )}
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Surgical Entry / Invoice
          </button>
        </div>
      </div>

      {/* Top 5 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total FY Business Billed
            </span>
            <span className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.billed)}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>{summary.invoiceCount} surgical invoices</span>
            <span>•</span>
            <span>{summary.unitsSold} units</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total FY Collected
            </span>
            <span className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <IndianRupee className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatINR(summary.collected)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Base {formatINR(summary.baseAmount)} − Cr Note {formatINR(summary.crNote)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Pending Dues
            </span>
            <span className="w-9 h-9 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 tabular-nums">
            {formatINR(summary.due)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {invoices.filter((i) => i.pending_due > 0).length} invoices with open balance
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Collection Efficiency
            </span>
            <span className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
              <Percent className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
            {formatPercent(summary.efficiency)}
          </div>
          <div className="mt-2 w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, summary.efficiency)}%` }}
            />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Doctor Payouts
            </span>
            <span className="w-9 h-9 rounded-lg bg-violet-50 text-violet-700 flex items-center justify-center">
              <Stethoscope className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-violet-700 tabular-nums">
            {formatINR(summary.doctorPayout)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Paid {formatINR(summary.doctorPayoutPaid)} • Pending {formatINR(summary.doctorPayoutPending)}
          </div>
        </div>
      </div>

      {/* Interactive Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 print-break-inside-avoid">
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="mb-3">
            <h2 className="text-base font-bold text-slate-900">Monthly Revenue vs. Collection (FY 2026–27)</h2>
            <p className="text-xs text-slate-500">Hover any month to inspect billed, collected, and pending dues</p>
          </div>
          <MonthlyRevenueCollectionChart monthly={summary.monthly} />
        </div>

        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="text-base font-bold text-slate-900">Division-Wise Revenue Split</h2>
            <p className="text-xs text-slate-500">Click any division to open its dedicated dashboard</p>
          </div>
          <DivisionSplitChart divisions={summary.divisions} onSelectDivision={onNavigateDivision} />
        </div>
      </div>

      {/* Month-on-Month Performance Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-teal-600" />
              Month-on-Month Performance (April 2026 – March 2027)
            </h2>
            <p className="text-xs text-slate-500">Click any active month row to jump into its Daily Sales Register</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Financial Month</th>
                <th className="py-3 px-4 text-right">Cases</th>
                <th className="py-3 px-4 text-right">Units</th>
                <th className="py-3 px-4 text-right">Base (₹)</th>
                <th className="py-3 px-4 text-right">Cr Note (₹)</th>
                <th className="py-3 px-4 text-right">Billed (₹)</th>
                <th className="py-3 px-4 text-right">Collected (₹)</th>
                <th className="py-3 px-4 text-right">Due (₹)</th>
                <th className="py-3 px-4 text-right">Dr Payout (₹)</th>
                <th className="py-3 px-4 text-right">Efficiency %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {summary.monthly.map((m) => {
                const hasActivity = m.invoiceCount > 0;
                return (
                  <tr
                    key={m.monthKey}
                    onClick={() => hasActivity && onNavigateMonth(m.monthKey)}
                    className={`transition-colors ${
                      hasActivity
                        ? "hover:bg-teal-50/40 cursor-pointer"
                        : "text-slate-400 bg-slate-50/30"
                    }`}
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{m.financialMonth}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{m.invoiceCount}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{m.unitsSold}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{formatINR(m.baseAmount)}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-700">
                      {m.crNote > 0 ? formatINR(m.crNote) : "₹0"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatINR(m.billed)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                      {formatINR(m.collected)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-semibold tabular-nums ${
                        m.due > 0 ? "text-rose-700" : "text-slate-500"
                      }`}
                    >
                      {formatINR(m.due)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-violet-700 tabular-nums">
                      {m.doctorPayout > 0 ? formatINR(m.doctorPayout) : "₹0"}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                          !hasActivity
                            ? "bg-slate-100 text-slate-400"
                            : m.efficiency >= 90
                            ? "bg-emerald-50 text-emerald-700"
                            : m.efficiency >= 60
                            ? "bg-amber-50 text-amber-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {formatPercent(m.efficiency)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-900 text-white text-sm font-bold">
                <td className="py-3 px-4">FY 2026–27 TOTAL</td>
                <td className="py-3 px-4 text-right tabular-nums">{summary.invoiceCount}</td>
                <td className="py-3 px-4 text-right tabular-nums">{summary.unitsSold}</td>
                <td className="py-3 px-4 text-right tabular-nums">{formatINR(summary.baseAmount)}</td>
                <td className="py-3 px-4 text-right tabular-nums text-amber-300">{formatINR(summary.crNote)}</td>
                <td className="py-3 px-4 text-right tabular-nums">{formatINR(summary.billed)}</td>
                <td className="py-3 px-4 text-right tabular-nums text-emerald-300">{formatINR(summary.collected)}</td>
                <td className="py-3 px-4 text-right tabular-nums text-rose-300">{formatINR(summary.due)}</td>
                <td className="py-3 px-4 text-right tabular-nums text-violet-300">{formatINR(summary.doctorPayout)}</td>
                <td className="py-3 px-4 text-right tabular-nums text-teal-300">{formatPercent(summary.efficiency)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

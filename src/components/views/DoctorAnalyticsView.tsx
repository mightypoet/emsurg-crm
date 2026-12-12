"use client";

import React, { useMemo, useState } from "react";
import { Eye, EyeOff, Download, Printer, Stethoscope, CheckCircle2, Clock } from "lucide-react";
import { computeDoctorAnalytics, DoctorLeaderboardRow } from "@/lib/analytics";
import { DIVISIONS, downloadCSV, formatINR, FY_MONTHS } from "@/lib/format";
import { ConfigItem, DoctorPayoutStatus, InvoiceRecord } from "@/lib/types";

interface DoctorAnalyticsViewProps {
  invoices: InvoiceRecord[];
  configItems: ConfigItem[];
  onRefresh?: () => Promise<void>;
}

export function DoctorAnalyticsView({ invoices, configItems, onRefresh }: DoctorAnalyticsViewProps) {
  const [division, setDivision] = useState<string>("ALL");
  const [fromMonth, setFromMonth] = useState<string>("2026-04");
  const [toMonth, setToMonth] = useState<string>("2027-03");
  const [caseType, setCaseType] = useState<string>("ALL");
  const [hideValues, setHideValues] = useState<boolean>(false);
  const [updatingDoctorId, setUpdatingDoctorId] = useState<string | null>(null);

  const caseTypes = useMemo(
    () => configItems.filter((c) => c.category === "case_type" && c.is_active === 1),
    [configItems]
  );

  const doctors = useMemo(
    () =>
      computeDoctorAnalytics(invoices, {
        division,
        fromMonth,
        toMonth,
        caseType,
      }),
    [invoices, division, fromMonth, toMonth, caseType]
  );

  const activeMonths = useMemo(
    () => FY_MONTHS.filter((m) => m.monthKey >= fromMonth && m.monthKey <= toMonth),
    [fromMonth, toMonth]
  );

  const handleExport = () => {
    const headers = [
      "Rank",
      "Doctor",
      "Primary Case Type",
      "Primary Institute",
      "Total Cases",
      "Total Units",
      ...(hideValues ? [] : ["Total Billed (INR)", "Collected (INR)", "Pending Due (INR)", "Doctor Payout (INR)", "Payout Paid (INR)", "Payout Pending (INR)"]),
      ...activeMonths.map((m) => `${m.shortLabel} (Cases/Qty)`),
    ];
    const rows = doctors.map((d, idx) => [
      idx + 1,
      d.doctorName,
      d.topCaseType,
      d.topInstitute,
      d.casesCount,
      d.unitsSold,
      ...(hideValues ? [] : [d.billed, d.collected, d.due, d.doctorPayout, d.doctorPayoutPaid, d.doctorPayoutPending]),
      ...d.monthlyBreakdown.map((m) => `${m.cases}c / ${m.qty}u`),
    ]);
    downloadCSV(`EMSURG_Top20_Doctors_${fromMonth}_to_${toMonth}.csv`, headers, rows);
  };

  const handleTogglePayoutStatus = async (doc: DoctorLeaderboardRow) => {
    const targetIds = doc.doctorPayoutPending > 0 ? doc.pendingPayoutInvoiceIds : doc.payoutInvoiceIds;
    if (targetIds.length === 0) return;
    const nextStatus: DoctorPayoutStatus = doc.doctorPayoutPending > 0 ? "paid" : "pending";
    setUpdatingDoctorId(doc.doctorId);
    try {
      const res = await fetch("/api/invoices/payout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ invoiceIds: targetIds, status: nextStatus }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update payout status");
      }
      await onRefresh?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update payout status");
    } finally {
      setUpdatingDoctorId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Stethoscope className="w-6 h-6 text-teal-600" />
            Doctor Analytics (Top 20 Leaderboard)
          </h1>
          <p className="text-sm text-slate-500">
            Surgeon contribution rankings with explicit Month-on-Month Quantity & Case activity (0 shown for inactive months)
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 no-print w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setHideValues((v) => !v)}
            className={`min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              hideValues
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            {hideValues ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {hideValues ? "Show ₹ Values" : "Hide ₹ Values (Mgmt Report)"}
          </button>
          <div className="grid grid-cols-2 sm:flex gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-500" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-500" /> Print
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Division</label>
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Divisions</option>
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Case Type</label>
          <select
            value={caseType}
            onChange={(e) => setCaseType(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Case Types</option>
            {caseTypes.map((ct) => (
              <option key={ct.id} value={ct.name}>
                {ct.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">From Month</label>
          <select
            value={fromMonth}
            onChange={(e) => {
              const val = e.target.value;
              setFromMonth(val);
              if (val > toMonth) setToMonth(val);
            }}
            className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
          >
            {FY_MONTHS.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.financialMonth}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">To Month</label>
          <select
            value={toMonth}
            onChange={(e) => {
              const val = e.target.value;
              setToMonth(val);
              if (val < fromMonth) setFromMonth(val);
            }}
            className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
          >
            {FY_MONTHS.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>
                {m.financialMonth}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Top {doctors.length} Surgeons by Sales Contribution
          </h2>
          <span className="text-xs text-slate-500">
            Cell format: <strong className="text-slate-700">Qty</strong> (Cases)
          </span>
        </div>

        <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3 whitespace-nowrap">#</th>
                <th className="py-3 px-3 sticky left-0 bg-slate-50 z-20 min-w-[140px] sm:min-w-[160px] whitespace-nowrap">Doctor Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Top Case / Hospital</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Cases</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Total QTY</th>
                {!hideValues && <th className="py-3 px-3 text-right whitespace-nowrap">Billed (₹)</th>}
                {!hideValues && <th className="py-3 px-3 text-right whitespace-nowrap">Due (₹)</th>}
                {!hideValues && <th className="py-3 px-3 text-right whitespace-nowrap">Dr Payout (₹)</th>}
                {activeMonths.map((m) => (
                  <th key={m.monthKey} className="py-3 px-2.5 text-center whitespace-nowrap">
                    {m.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doctors.length === 0 ? (
                <tr>
                  <td
                    colSpan={(hideValues ? 5 : 8) + activeMonths.length}
                    className="py-10 text-center text-slate-500"
                  >
                    No surgeon activity found for the selected filters.
                  </td>
                </tr>
              ) : (
                doctors.map((d, idx) => (
                  <tr key={d.doctorId} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-bold text-slate-400 whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                      {d.doctorName}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-semibold text-[11px]">
                        {d.topCaseType}
                      </span>
                      <div className="text-[11px] text-slate-400 truncate max-w-[160px] mt-0.5">
                        {d.topInstitute}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">{d.casesCount}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">{d.unitsSold}</td>
                    {!hideValues && (
                      <td className="py-2.5 px-3 text-right font-bold text-teal-800 tabular-nums whitespace-nowrap">
                        {formatINR(d.billed)}
                      </td>
                    )}
                    {!hideValues && (
                      <td
                        className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                          d.due > 0 ? "text-rose-700" : "text-slate-400"
                        }`}
                      >
                        {formatINR(d.due)}
                      </td>
                    )}
                    {!hideValues && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {d.doctorPayout > 0 ? (
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <span className="font-bold text-violet-700 tabular-nums">
                              {formatINR(d.doctorPayout)}
                            </span>
                            <button
                              type="button"
                              disabled={updatingDoctorId === d.doctorId}
                              onClick={() => handleTogglePayoutStatus(d)}
                              title={
                                d.doctorPayoutPending > 0
                                  ? "Click to mark pending doctor payouts as Paid"
                                  : "All payouts Paid — click to revert to Pending"
                              }
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                                d.doctorPayoutPending > 0
                                  ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              }`}
                            >
                              {updatingDoctorId === d.doctorId ? (
                                "Saving..."
                              ) : d.doctorPayoutPending > 0 ? (
                                <>
                                  <Clock className="w-2.5 h-2.5" /> Pending • Mark Paid
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-2.5 h-2.5" /> Paid
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-300 tabular-nums">₹0</span>
                        )}
                      </td>
                    )}
                    {d.monthlyBreakdown.map((mb) => (
                      <td
                        key={mb.monthKey}
                        className={`py-2.5 px-2.5 text-center tabular-nums border-l border-slate-100 ${
                          mb.qty > 0 ? "bg-teal-50/30 font-semibold text-slate-900" : "text-slate-300"
                        }`}
                      >
                        {mb.qty === 0 ? (
                          <span>0</span>
                        ) : (
                          <div>
                            <span>{mb.qty}</span>
                            <span className="text-[10px] text-slate-400 ml-0.5">({mb.cases}c)</span>
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

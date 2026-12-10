"use client";

import React, { useMemo } from "react";
import { ArrowLeft, Building2, Download, IndianRupee, Printer } from "lucide-react";
import { buildPartyLedger, computeInstituteAnalytics } from "@/lib/analytics";
import { downloadCSV, formatDateIN, formatINR, formatPercent } from "@/lib/format";
import { InvoiceRecord } from "@/lib/types";

interface InstituteLedgerViewProps {
  invoices: InvoiceRecord[];
  selectedInstituteId: string | null;
  onSelectInstitute: (instituteId: string | null) => void;
  onOpenPayment: (invoice: InvoiceRecord) => void;
}

export function InstituteLedgerView({
  invoices,
  selectedInstituteId,
  onSelectInstitute,
  onOpenPayment,
}: InstituteLedgerViewProps) {
  const institutes = useMemo(() => computeInstituteAnalytics(invoices), [invoices]);

  const ledgerData = useMemo(() => {
    if (!selectedInstituteId) return null;
    return buildPartyLedger(invoices, selectedInstituteId);
  }, [invoices, selectedInstituteId]);

  const handleExportInstitutes = () => {
    const headers = [
      "Rank",
      "Institute / Hospital",
      "Invoices",
      "Units (QTY)",
      "Base Amount",
      "Cr Note",
      "Net Business Contribution",
      "Collected",
      "Pending Due",
      "Efficiency %",
    ];
    const rows = institutes.map((inst, i) => [
      i + 1,
      inst.instituteName,
      inst.invoiceCount,
      inst.unitsSold,
      inst.baseAmount,
      inst.crNote,
      inst.billed,
      inst.collected,
      inst.due,
      inst.efficiency.toFixed(1),
    ]);
    downloadCSV("EMSURG_Institutes_Ranking.csv", headers, rows);
  };

  const handleExportLedger = () => {
    if (!ledgerData || !ledgerData.summary) return;
    const headers = [
      "Date",
      "Type",
      "Invoice No",
      "Doctor",
      "Case Type",
      "Particulars",
      "Debit (Billed)",
      "Credit (Cr Note / Paid)",
      "Running Balance",
    ];
    const rows = ledgerData.entries.map((e) => [
      e.date,
      e.type,
      e.invoiceNo,
      e.doctorName,
      e.caseType,
      e.particulars,
      e.debit,
      e.credit,
      e.runningBalance,
    ]);
    downloadCSV(
      `EMSURG_Party_Ledger_${ledgerData.summary.instituteName.replace(/\s+/g, "_")}.csv`,
      headers,
      rows
    );
  };

  if (selectedInstituteId && ledgerData?.summary) {
    const { summary, entries, instituteInvoices } = ledgerData;
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectInstitute(null)}
              className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer no-print"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Dynamic Party Ledger
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {summary.instituteName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleExportLedger}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-500" /> Export Ledger CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-500" /> Print Ledger
            </button>
          </div>
        </div>

        {/* Party Summary + Ageing */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">Net Billed</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-1">
                {formatINR(summary.billed)}
              </div>
              <div className="text-[11px] text-slate-500">
                {summary.invoiceCount} inv • {summary.unitsSold} units
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">Cr Notes</div>
              <div className="text-lg font-bold text-amber-700 tabular-nums mt-1">
                {formatINR(summary.crNote)}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">Collected</div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums mt-1">
                {formatINR(summary.collected)}
              </div>
              <div className="text-[11px] text-slate-500">{formatPercent(summary.efficiency)}</div>
            </div>
            <div className="bg-rose-50/70 rounded-xl border border-rose-200 p-4">
              <div className="text-[11px] font-bold uppercase text-rose-700">Closing Due</div>
              <div className="text-lg font-bold text-rose-800 tabular-nums mt-1">
                {formatINR(summary.due)}
              </div>
            </div>
          </div>

          {/* Ageing Buckets */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Receivables Ageing Analysis (Pending Dues)
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500 font-semibold">0–30 Days</div>
                <div className="text-xs font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatINR(summary.ageing.bucket0_30)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[10px] text-amber-700 font-semibold">31–60 Days</div>
                <div className="text-xs font-bold text-amber-900 tabular-nums mt-0.5">
                  {formatINR(summary.ageing.bucket31_60)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-orange-50 border border-orange-200">
                <div className="text-[10px] text-orange-700 font-semibold">61–90 Days</div>
                <div className="text-xs font-bold text-orange-900 tabular-nums mt-0.5">
                  {formatINR(summary.ageing.bucket61_90)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200">
                <div className="text-[10px] text-rose-700 font-semibold">90+ Days</div>
                <div className="text-xs font-bold text-rose-900 tabular-nums mt-0.5">
                  {formatINR(summary.ageing.bucket90Plus)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Open Invoices Quick Pay Strip */}
        {instituteInvoices.some((i) => i.pending_due > 0) && (
          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 no-print">
            <div className="text-xs font-bold text-amber-900 mb-2">
              Open Invoices Awaiting Payment ({instituteInvoices.filter((i) => i.pending_due > 0).length})
            </div>
            <div className="flex flex-wrap gap-2">
              {instituteInvoices
                .filter((i) => i.pending_due > 0)
                .map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onOpenPayment(inv)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:border-teal-600 text-xs font-semibold text-slate-800 shadow-2xs cursor-pointer"
                  >
                    <span>{inv.invoice_no}</span>
                    <span className="text-rose-700 tabular-nums">{formatINR(inv.pending_due)}</span>
                    <span className="text-teal-700 inline-flex items-center gap-0.5">
                      <IndianRupee className="w-3 h-3" /> Collect
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* Statement / Running Ledger Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-bold text-slate-900">
              Statement of Account (Invoices, Credit Notes, Payments & Running Balance)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Voucher Type</th>
                  <th className="py-3 px-4">Invoice No</th>
                  <th className="py-3 px-4">Doctor / Case</th>
                  <th className="py-3 px-4">Particulars</th>
                  <th className="py-3 px-4 text-right">Debit (₹)</th>
                  <th className="py-3 px-4 text-right">Credit (₹)</th>
                  <th className="py-3 px-4 text-right">Running Bal (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 tabular-nums whitespace-nowrap text-slate-600">
                      {formatDateIN(entry.date)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          entry.type === "INVOICE"
                            ? "bg-slate-100 text-slate-800"
                            : entry.type === "CREDIT_NOTE"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {entry.type.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {entry.invoiceNo}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {entry.doctorName} • {entry.caseType}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-md">{entry.particulars}</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {entry.debit > 0 ? formatINR(entry.debit) : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                      {entry.credit > 0 ? formatINR(entry.credit) : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                      {formatINR(entry.runningBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-teal-600" />
            Institute / Distributor Analytics & Party Ledger
          </h1>
          <p className="text-sm text-slate-500">
            Click any hospital or distributor to inspect its Dynamic Party Ledger, running balance, and ageing
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportInstitutes}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Download className="w-4 h-4 text-slate-500" /> Export CSV
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Institute / Hospital</th>
                <th className="py-3 px-4 text-right">Invoices</th>
                <th className="py-3 px-4 text-right">Total QTY</th>
                <th className="py-3 px-4 text-right">Net Billed (₹)</th>
                <th className="py-3 px-4 text-right">Collected (₹)</th>
                <th className="py-3 px-4 text-right">Pending Due (₹)</th>
                <th className="py-3 px-4 text-right">Efficiency</th>
                <th className="py-3 px-4 text-right">Ledger</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {institutes.map((inst, idx) => (
                <tr
                  key={inst.instituteId}
                  onClick={() => onSelectInstitute(inst.instituteId)}
                  className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 font-bold text-slate-400">{idx + 1}</td>
                  <td className="py-3 px-4 font-bold text-slate-900">{inst.instituteName}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{inst.invoiceCount}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">{inst.unitsSold}</td>
                  <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                    {formatINR(inst.billed)}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                    {formatINR(inst.collected)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-bold tabular-nums ${
                      inst.due > 0 ? "text-rose-700" : "text-slate-400"
                    }`}
                  >
                    {formatINR(inst.due)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                      {formatPercent(inst.efficiency)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span className="text-teal-700 font-semibold hover:underline">Open Ledger →</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Download,
  IndianRupee,
  Phone,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  buildUnifiedPartyLedger,
  computeUnifiedPartySummaries,
  normPartyKey,
} from "@/lib/analytics";
import { downloadCSV, formatDateIN, formatINR } from "@/lib/format";
import {
  DistributorDirectoryEntry,
  InvoiceRecord,
  PartyLedgerEntryRecord,
  PartyLedgerVoucherType,
  TallyDebtorLedger,
} from "@/lib/types";

interface InstituteLedgerViewProps {
  invoices: InvoiceRecord[];
  distributorDirectory?: DistributorDirectoryEntry[];
  tallyLedgers?: TallyDebtorLedger[];
  partyLedgerEntries?: PartyLedgerEntryRecord[];
  selectedInstituteId: string | null;
  onSelectInstitute: (instituteId: string | null) => void;
  onOpenPayment: (invoice: InvoiceRecord) => void;
  onRefresh?: () => Promise<void>;
}

export function InstituteLedgerView({
  invoices,
  distributorDirectory = [],
  tallyLedgers = [],
  partyLedgerEntries = [],
  selectedInstituteId,
  onSelectInstitute,
  onOpenPayment,
  onRefresh,
}: InstituteLedgerViewProps) {
  const [search, setSearch] = useState("");
  const [listFilter, setListFilter] = useState<"ALL" | "DIRECTORY" | "OPEN_BAL">("ALL");

  // Modal state for "+ Log Receipt / UTR / Adjustment"
  const [modalOpen, setModalOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [voucherType, setVoucherType] = useState<PartyLedgerVoucherType>("Receipt");
  const [voucherRef, setVoucherRef] = useState("");
  const [paymentMode, setPaymentMode] = useState("NEFT");
  const [amount, setAmount] = useState("");
  const [narration, setNarration] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const ledgerSources = useMemo(
    () => ({
      invoices,
      distributorDirectory,
      tallyLedgers,
      partyLedgerEntries,
    }),
    [invoices, distributorDirectory, tallyLedgers, partyLedgerEntries]
  );

  const allParties = useMemo(() => computeUnifiedPartySummaries(ledgerSources), [ledgerSources]);

  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allParties.filter((p) => {
      if (listFilter === "DIRECTORY" && !p.isDirectoryMapped) return false;
      if (listFilter === "OPEN_BAL" && p.netClosingBalance <= 0.01) return false;
      if (!q) return true;
      return (
        p.partyName.toLowerCase().includes(q) ||
        p.division.toLowerCase().includes(q) ||
        p.zone.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q) ||
        p.pocName.toLowerCase().includes(q)
      );
    });
  }, [allParties, search, listFilter]);

  const listTotals = useMemo(() => {
    return filteredParties.reduce(
      (acc, p) => {
        acc.opening += p.openingBalance;
        acc.billed += p.billedNet;
        acc.debit += p.totalDebit;
        acc.credit += p.totalCredit;
        acc.closing += p.netClosingBalance;
        return acc;
      },
      { opening: 0, billed: 0, debit: 0, credit: 0, closing: 0 }
    );
  }, [filteredParties]);

  // Resolve selectedInstituteId which might be an invoice.institute_id OR a party name / key
  const resolvedPartyName = useMemo(() => {
    if (!selectedInstituteId) return null;
    const targetNorm = normPartyKey(selectedInstituteId);
    const byParty = allParties.find(
      (p) => p.partyKey === targetNorm || p.partyName === selectedInstituteId
    );
    if (byParty) return byParty.partyName;
    const byInvId = invoices.find((i) => i.institute_id === selectedInstituteId);
    if (byInvId) return byInvId.institute_name;
    return selectedInstituteId;
  }, [selectedInstituteId, allParties, invoices]);

  const ledgerData = useMemo(() => {
    if (!resolvedPartyName) return null;
    return buildUnifiedPartyLedger(resolvedPartyName, ledgerSources);
  }, [resolvedPartyName, ledgerSources]);

  const handleExportInstitutes = () => {
    const headers = [
      "Rank",
      "Party Name",
      "Type",
      "Division",
      "Zone",
      "Region",
      "POC Name",
      "POC Phone",
      "Credit Days",
      "Opening Balance (INR)",
      "Invoices",
      "Units (QTY)",
      "CRM Billed Base (INR)",
      "Total Debit (INR)",
      "Total Credit (INR)",
      "Net Closing Balance (INR)",
    ];
    const rows = filteredParties.map((p, i) => [
      i + 1,
      p.partyName,
      p.partyType,
      p.division,
      p.zone,
      p.region,
      p.pocName,
      p.pocPhone,
      p.creditDays,
      p.openingBalance,
      p.invoiceCount,
      p.unitsSold,
      p.billedBase,
      p.totalDebit,
      p.totalCredit,
      p.netClosingBalance,
    ]);
    downloadCSV("EMSURG_Unified_Party_Balances.csv", headers, rows);
  };

  const handleExportLedger = () => {
    if (!ledgerData) return;
    const { summary, entries } = ledgerData;
    const headers = [
      "Date",
      "Voucher Type",
      "Ref / Invoice No",
      "Doctor / Mode",
      "Particulars",
      "Debit (INR)",
      "Credit (INR)",
      "Running Balance (INR)",
    ];
    const rows = entries.map((e) => [
      e.date,
      e.voucherType,
      e.voucherRef,
      e.doctorName !== "—" ? e.doctorName : e.paymentMode,
      e.narration,
      e.debit,
      e.credit,
      e.runningBalance,
    ]);
    downloadCSV(
      `EMSURG_Party_Ledger_${summary.partyName.replace(/\s+/g, "_")}.csv`,
      headers,
      rows
    );
  };

  const handleOpenAddModal = () => {
    setEntryDate(new Date().toISOString().slice(0, 10));
    setVoucherType("Receipt");
    setVoucherRef("");
    setPaymentMode("NEFT");
    setAmount("");
    setNarration("");
    setModalOpen(true);
  };

  const handleSaveLedgerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerData) return;
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      alert("Please enter a valid positive amount.");
      return;
    }

    const isDebit = voucherType === "Opening Balance";
    setSavingEntry(true);
    try {
      const res = await fetch("/api/ledger-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          party_name: ledgerData.summary.partyName,
          entry_date: entryDate,
          voucher_type: voucherType,
          voucher_ref: voucherRef.trim() || null,
          narration: narration.trim() || `${voucherType} recorded in CRM Ledger`,
          debit_amount: isDebit ? numAmount : 0,
          credit_amount: isDebit ? 0 : numAmount,
          payment_mode: voucherType === "Credit Note" ? "Credit Note" : paymentMode,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save ledger entry");
      }
      setModalOpen(false);
      await onRefresh?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save ledger entry");
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteManualEntry = async (id: string) => {
    if (!confirm("Delete this manual ledger entry?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/ledger-entries?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to delete ledger entry");
      }
      await onRefresh?.();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete ledger entry");
    } finally {
      setDeletingId(null);
    }
  };

  if (selectedInstituteId && ledgerData) {
    const { summary, entries, partyInvoices } = ledgerData;
    const openInvoices = partyInvoices.filter((i) => i.pending_due > 0);

    return (
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => onSelectInstitute(null)}
              className="p-2 mt-0.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer no-print"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                  Unified Dynamic Party Ledger
                </span>
                <span
                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    summary.isDirectoryMapped
                      ? "bg-teal-50 text-teal-800 border border-teal-200"
                      : "bg-slate-100 text-slate-700 border border-slate-200"
                  }`}
                >
                  {summary.partyType}
                </span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
                {summary.partyName}
              </h1>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 no-print w-full sm:w-auto">
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Receipt / UTR / Adjustment
            </button>
            <div className="grid grid-cols-2 sm:flex gap-2">
              <button
                type="button"
                onClick={handleExportLedger}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-500" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-500" /> Print Ledger
              </button>
            </div>
          </div>
        </div>

        {/* Header Metadata Bar (Distributor Directory or Direct CRM Institute fallback) */}
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-3.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs shadow-2xs">
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Division</span>
            <span className="font-bold text-slate-900">{summary.division}</span>
          </div>
          <div className="h-6 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Zone / Region</span>
            <span className="font-semibold text-slate-800">
              {summary.zone}
              {summary.region !== "—" ? ` • ${summary.region}` : ""}
            </span>
          </div>
          <div className="h-6 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">POC Contact</span>
            <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-teal-600" />
              {summary.pocName}
              {summary.pocPhone !== "—" && (
                <span className="text-slate-500 inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {summary.pocPhone}
                </span>
              )}
            </span>
          </div>
          <div className="h-6 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-slate-400 font-semibold uppercase text-[10px] block">Credit Terms</span>
            <span className="font-bold text-slate-900">{summary.creditDays} Days</span>
          </div>
          {summary.tallyClosingBalance !== null && (
            <>
              <div className="h-6 w-px bg-slate-200 hidden sm:block" />
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px] block">Tally Closing Ref</span>
                <span className="font-bold text-indigo-700 tabular-nums">
                  {formatINR(summary.tallyClosingBalance)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Party Financial KPIs + Ageing */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Total Debit</div>
              <div title={formatINR(summary.totalDebit)} className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums break-words truncate mt-1">
                {formatINR(summary.totalDebit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                Op {formatINR(summary.openingBalance, true)} + Sales {formatINR(summary.billedBase, true)}
              </div>
            </div>
            <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Total Credit</div>
              <div title={formatINR(summary.totalCredit)} className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums break-words truncate mt-1">
                {formatINR(summary.totalCredit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                {summary.tallyClosingBalance !== null
                  ? "Tally FY Credit + Post-Cutoff"
                  : `Paid ${formatINR(summary.invoicePaid + summary.manualReceipts, true)} • CrN ${formatINR(
                      summary.crNote + summary.manualCreditNotes,
                      true
                    )}`}
              </div>
            </div>
            <div className="min-w-0 bg-rose-50/70 rounded-xl border border-rose-200 p-4">
              <div className="text-[11px] font-bold uppercase text-rose-700 truncate">Net Closing Bal</div>
              <div title={formatINR(summary.netClosingBalance)} className="text-lg sm:text-xl font-bold text-rose-800 tabular-nums break-words truncate mt-1">
                {formatINR(summary.netClosingBalance)}
              </div>
              <div className="text-[11px] text-rose-600 mt-0.5 truncate">
                {summary.netClosingBalance < 0 ? "Advance / Credit Bal" : "Receivable"}
              </div>
            </div>
            <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400 truncate">CRM Invoices</div>
              <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1">
                {summary.invoiceCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">{summary.unitsSold} units sold</div>
            </div>
          </div>

          {/* Ageing Buckets */}
          <div className="min-w-0 lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Receivables Ageing Analysis (FIFO Outstanding)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="min-w-0 p-2 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500 font-semibold">0–30 Days</div>
                <div title={formatINR(summary.ageing.bucket0_30)} className="text-xs font-bold text-slate-900 tabular-nums truncate mt-0.5">
                  {formatINR(summary.ageing.bucket0_30)}
                </div>
              </div>
              <div className="min-w-0 p-2 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[10px] text-amber-700 font-semibold">31–60 Days</div>
                <div title={formatINR(summary.ageing.bucket31_60)} className="text-xs font-bold text-amber-900 tabular-nums truncate mt-0.5">
                  {formatINR(summary.ageing.bucket31_60)}
                </div>
              </div>
              <div className="min-w-0 p-2 rounded-lg bg-orange-50 border border-orange-200">
                <div className="text-[10px] text-orange-700 font-semibold">61–90 Days</div>
                <div title={formatINR(summary.ageing.bucket61_90)} className="text-xs font-bold text-orange-900 tabular-nums truncate mt-0.5">
                  {formatINR(summary.ageing.bucket61_90)}
                </div>
              </div>
              <div className="min-w-0 p-2 rounded-lg bg-rose-50 border border-rose-200">
                <div className="text-[10px] text-rose-700 font-semibold">90+ Days</div>
                <div title={formatINR(summary.ageing.bucket90Plus)} className="text-xs font-bold text-rose-900 tabular-nums truncate mt-0.5">
                  {formatINR(summary.ageing.bucket90Plus)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Open Invoices Quick Pay Strip */}
        {openInvoices.length > 0 && (
          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 no-print">
            <div className="text-xs font-bold text-amber-900 mb-2">
              Open Invoices Awaiting Invoice-Level Payment ({openInvoices.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {openInvoices.map((inv) => (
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

        {/* Unified Running Statement Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Unified Statement of Account (Opening Balance, Invoices, UTR Receipts & Credit Notes)
              </h2>
              <p className="text-[11px] text-slate-500">
                Chronological party ledger replacing EMSURG Distributor Books
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500">{entries.length} ledger rows</span>
          </div>
          <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Voucher Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">Ref / Invoice No</th>
                  <th className="py-3 px-4 whitespace-nowrap">Doctor / Mode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Particulars</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Debit (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Credit (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Running Bal (₹)</th>
                  <th className="py-3 px-3 text-right no-print whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      No transactions recorded yet for {summary.partyName}. Use &ldquo;Log Receipt / UTR / Adjustment&rdquo; to add an entry.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 tabular-nums whitespace-nowrap text-slate-600 sticky left-0 bg-white z-10">
                        {formatDateIN(entry.date)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            entry.voucherType === "Opening Balance"
                              ? "bg-indigo-50 text-indigo-800"
                              : entry.voucherType === "Sales Invoice"
                              ? "bg-slate-100 text-slate-800"
                              : entry.voucherType === "Credit Note"
                              ? "bg-amber-50 text-amber-800"
                              : entry.voucherType === "Tally Adjustment"
                              ? "bg-violet-50 text-violet-800"
                              : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {entry.voucherType}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {entry.voucherRef}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {entry.doctorName !== "—" ? entry.doctorName : entry.paymentMode}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 min-w-[200px] max-w-md">{entry.narration}</td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {entry.debit > 0 ? formatINR(entry.debit) : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {entry.credit > 0 ? formatINR(entry.credit) : "—"}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                          entry.runningBalance > 0 ? "text-slate-900" : "text-emerald-700"
                        }`}
                      >
                        {formatINR(entry.runningBalance)}
                      </td>
                      <td className="py-2.5 px-3 text-right no-print whitespace-nowrap">
                        {entry.source === "MANUAL_LEDGER" && entry.manualEntryId ? (
                          <button
                            type="button"
                            disabled={deletingId === entry.manualEntryId}
                            onClick={() => handleDeleteManualEntry(entry.manualEntryId!)}
                            title="Delete manual entry"
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {entries.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-900 text-white font-bold">
                    <td colSpan={5} className="py-3 px-4 sticky left-0 bg-slate-900 z-10 whitespace-nowrap">
                      NET CLOSING BALANCE
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{formatINR(summary.totalDebit)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-emerald-300 whitespace-nowrap">
                      {formatINR(summary.totalCredit)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-amber-300 whitespace-nowrap">
                      {formatINR(summary.netClosingBalance)}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Add Manual Ledger Entry Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 no-print">
            <div className="bg-white rounded-none sm:rounded-2xl border border-slate-200 shadow-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-lg overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Log Receipt / UTR / Adjustment
                  </h3>
                  <p className="text-xs text-slate-500 truncate">{summary.partyName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveLedgerEntry} className="flex-1 flex flex-col overflow-hidden text-xs">
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold uppercase text-slate-500 mb-1">
                        Entry Date
                      </label>
                      <input
                        type="date"
                        required
                        value={entryDate}
                        onChange={(e) => setEntryDate(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-500 mb-1">
                        Voucher Type
                      </label>
                      <select
                        value={voucherType}
                        onChange={(e) => setVoucherType(e.target.value as PartyLedgerVoucherType)}
                        className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900"
                      >
                        <option value="Receipt">Receipt (UTR / Cheque / Payment)</option>
                        <option value="Credit Note">Credit Note / Adjustment</option>
                        <option value="Opening Balance">Opening Balance (Debit)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold uppercase text-slate-500 mb-1">
                        UTR / Cheque / Voucher Ref
                      </label>
                      <input
                        type="text"
                        value={voucherRef}
                        onChange={(e) => setVoucherRef(e.target.value)}
                        placeholder="e.g. UTRHDFC260912 / CN-04"
                        className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-500 mb-1">
                        Payment Mode
                      </label>
                      <select
                        value={voucherType === "Credit Note" ? "Credit Note" : paymentMode}
                        disabled={voucherType === "Credit Note"}
                        onChange={(e) => setPaymentMode(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900 disabled:bg-slate-100"
                      >
                        <option value="NEFT">NEFT / RTGS</option>
                        <option value="UPI">UPI</option>
                        <option value="Cheque">Cheque</option>
                        <option value="Cash">Cash</option>
                        <option value="Adjustment">Adjustment</option>
                        <option value="Credit Note">Credit Note</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">
                      Amount (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="Enter amount in INR"
                      className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-sm font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">
                      Narration / Remarks
                    </label>
                    <input
                      type="text"
                      value={narration}
                      onChange={(e) => setNarration(e.target.value)}
                      placeholder="e.g. On-account part payment received against April-June bills"
                      className="w-full min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900"
                    />
                  </div>
                </div>

                <div className="px-5 py-3.5 flex justify-end gap-2 border-t border-slate-200 bg-slate-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEntry}
                    className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    {savingEntry ? "Saving..." : "Save to Party Ledger"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-teal-600" />
            Institutes, Distributors & Unified Party Ledgers
          </h1>
          <p className="text-sm text-slate-500">
            Unified books combining Opening Balances, CRM Sales Invoices, UTR Receipts & Credit Notes across all hospitals & distributors
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportInstitutes}
          className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer w-full sm:w-auto"
        >
          <Download className="w-4 h-4 text-slate-500" /> Export Balances CSV
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Parties Shown</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1">
            {filteredParties.length}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Opening Balance</div>
          <div title={formatINR(listTotals.opening)} className="text-lg sm:text-xl font-bold text-indigo-700 tabular-nums break-words truncate mt-1">
            {formatINR(listTotals.opening)}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Total Debit</div>
          <div title={formatINR(listTotals.debit)} className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums break-words truncate mt-1">
            {formatINR(listTotals.debit)}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Total Credit</div>
          <div title={formatINR(listTotals.credit)} className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums break-words truncate mt-1">
            {formatINR(listTotals.credit)}
          </div>
        </div>
        <div className="min-w-0 bg-rose-50/70 rounded-xl border border-rose-200 p-4 sm:col-span-2 lg:col-span-4 xl:col-span-1">
          <div className="text-[11px] font-bold uppercase text-rose-700 truncate">Net Closing Due</div>
          <div title={formatINR(listTotals.closing)} className="text-lg sm:text-xl font-bold text-rose-800 tabular-nums break-words truncate mt-1">
            {formatINR(listTotals.closing)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 sm:max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by party, division, zone, region or POC..."
            className="w-full min-h-[44px] sm:min-h-0 h-9 pl-9 pr-3 rounded-lg border border-slate-300 text-sm sm:text-xs text-slate-900"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
          {(
            [
              { id: "ALL", label: "All Parties" },
              { id: "DIRECTORY", label: "Distributor Directory" },
              { id: "OPEN_BAL", label: "Receivable > ₹0" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setListFilter(f.id)}
              className={`min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                listFilter === f.id
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Party Ranking Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">#</th>
                <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 min-w-[160px] whitespace-nowrap">Party / Institute</th>
                <th className="py-3 px-4 whitespace-nowrap">Division / Zone</th>
                <th className="py-3 px-4 whitespace-nowrap">POC / Terms</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Opening (₹)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">CRM Sales (₹)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Total Credit (₹)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Closing Bal (₹)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Ledger</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredParties.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No matching hospitals or distributors found.
                  </td>
                </tr>
              ) : (
                filteredParties.map((p, idx) => (
                  <tr
                    key={p.partyKey}
                    onClick={() => onSelectInstitute(p.partyName)}
                    className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-3 px-4 sticky left-0 bg-white z-10">
                      <div className="font-bold text-slate-900 whitespace-nowrap">{p.partyName}</div>
                      <div className="text-[11px] text-slate-400 whitespace-nowrap">
                        {p.isDirectoryMapped ? p.partyType : "Direct CRM Institute"} • {p.invoiceCount} inv
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      <div className="font-semibold">{p.division}</div>
                      <div className="text-[11px] text-slate-400">{p.zone}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      <div>{p.pocName}</div>
                      <div className="text-[11px] text-slate-400">{p.creditDays}d credit</div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-indigo-700 tabular-nums whitespace-nowrap">
                      {p.openingBalance !== 0 ? formatINR(p.openingBalance) : "₹0"}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(p.billedBase)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatINR(p.totalCredit)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                        p.netClosingBalance > 0 ? "text-rose-700" : "text-slate-400"
                      }`}
                    >
                      {formatINR(p.netClosingBalance)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span className="text-teal-700 font-semibold hover:underline">Open Ledger →</span>
                    </td>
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

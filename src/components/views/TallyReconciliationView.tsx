"use client";

import React, { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileUp,
  Landmark,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import { downloadCSV, formatINR, formatPercent } from "@/lib/format";
import {
  deduplicateLatestTallyLedgers,
  formatShortZoneName,
  parsePeriodEndDateScore,
} from "@/lib/tallyExtractor";
import { ConfigItem, InvoiceRecord, TallyDebtorLedger } from "@/lib/types";

interface TallyReconciliationViewProps {
  ledgers: TallyDebtorLedger[];
  invoices: InvoiceRecord[];
  configItems: ConfigItem[];
  onRefresh: () => Promise<void>;
  onUploadTally: () => void;
  onOpenInstituteLedger: (instituteId: string) => void;
}

export function TallyReconciliationView({
  ledgers,
  invoices,
  configItems,
  onRefresh,
  onUploadTally,
  onOpenInstituteLedger,
}: TallyReconciliationViewProps) {
  const periods = useMemo(
    () =>
      Array.from(new Set(ledgers.map((l) => l.period_label))).sort((a, b) =>
        parsePeriodEndDateScore(b).localeCompare(parsePeriodEndDateScore(a))
      ),
    [ledgers]
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>("ALL");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "UNMAPPED" | "VARIANCE">("ALL");
  const [search, setSearch] = useState("");
  const [savingParty, setSavingParty] = useState<string | null>(null);
  const [deletingPeriod, setDeletingPeriod] = useState(false);

  const activePeriod =
    selectedPeriod !== "ALL" && periods.includes(selectedPeriod)
      ? selectedPeriod
      : periods.length === 1
      ? periods[0]
      : "ALL";

  const periodLedgers = useMemo(() => {
    if (activePeriod === "ALL") {
      return deduplicateLatestTallyLedgers(ledgers);
    }
    return ledgers.filter((l) => l.period_label === activePeriod);
  }, [ledgers, activePeriod]);

  const oldestPeriod = periods.length > 1 ? periods[periods.length - 1] : null;
  const periodToDelete = activePeriod !== "ALL" ? activePeriod : oldestPeriod;

  const crmInstitutes = useMemo(() => {
    const set = new Set<string>();
    for (const c of configItems) {
      if (c.category === "institute" && c.is_active === 1) set.add(c.name);
    }
    for (const inv of invoices) {
      if (inv.institute_name) set.add(inv.institute_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [configItems, invoices]);

  const crmBilledByInstitute = useMemo(() => {
    const map = new Map<string, { billed: number; collected: number; due: number; count: number }>();
    for (const inv of invoices) {
      const key = inv.institute_name.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { billed: 0, collected: 0, due: 0, count: 0 });
      }
      const entry = map.get(key)!;
      entry.billed += inv.net_total;
      entry.collected += inv.paid_amount;
      entry.due += inv.pending_due;
      entry.count += 1;
    }
    return map;
  }, [invoices]);

  // Official Tally Totals
  const kpis = useMemo(() => {
    let opening = 0;
    let debit = 0;
    let credit = 0;
    let closing = 0;
    let unmapped = 0;

    for (const l of periodLedgers) {
      opening += l.opening_balance;
      debit += l.debit_billed;
      credit += l.credit_collected;
      closing += l.closing_balance;
      if (!l.crm_institute_name) unmapped++;
    }

    const collectionRatio = debit > 0 ? (credit / debit) * 100 : 0;
    const totalPoolRatio = opening + debit > 0 ? (credit / (opening + debit)) * 100 : 0;

    return {
      opening,
      debit,
      credit,
      closing,
      unmapped,
      collectionRatio,
      totalPoolRatio,
    };
  }, [periodLedgers]);

  // Zone / Group Breakdown
  const zoneBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        zone_group: string;
        shortZone: string;
        parties: number;
        opening: number;
        debit: number;
        credit: number;
        closing: number;
      }
    >();

    for (const l of periodLedgers) {
      if (!map.has(l.zone_group)) {
        map.set(l.zone_group, {
          zone_group: l.zone_group,
          shortZone: formatShortZoneName(l.zone_group),
          parties: 0,
          opening: 0,
          debit: 0,
          credit: 0,
          closing: 0,
        });
      }
      const z = map.get(l.zone_group)!;
      z.parties += 1;
      z.opening += l.opening_balance;
      z.debit += l.debit_billed;
      z.credit += l.credit_collected;
      z.closing += l.closing_balance;
    }

    return Array.from(map.values())
      .map((z) => ({
        ...z,
        ratio: z.debit > 0 ? (z.credit / z.debit) * 100 : 0,
      }))
      .sort((a, b) => b.closing - a.closing);
  }, [periodLedgers]);

  // Enriched reconciliation rows
  const reconciledRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodLedgers
      .map((l) => {
        const crmMatch = l.crm_institute_name
          ? crmBilledByInstitute.get(l.crm_institute_name.trim().toLowerCase())
          : undefined;
        const crmBilled = crmMatch?.billed ?? 0;
        const variance = l.crm_institute_name ? l.debit_billed - crmBilled : l.debit_billed;
        return {
          ...l,
          shortZone: formatShortZoneName(l.zone_group),
          crmBilled,
          crmInvoices: crmMatch?.count ?? 0,
          variance,
        };
      })
      .filter((r) => {
        if (zoneFilter !== "ALL" && r.zone_group !== zoneFilter) return false;
        if (statusFilter === "UNMAPPED" && r.crm_institute_name) return false;
        if (statusFilter === "VARIANCE" && Math.abs(r.variance) < 1) return false;
        if (q) {
          const hit =
            r.tally_party_name.toLowerCase().includes(q) ||
            (r.crm_institute_name || "").toLowerCase().includes(q) ||
            r.zone_group.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });
  }, [periodLedgers, crmBilledByInstitute, zoneFilter, statusFilter, search]);

  const handleSaveMapping = async (tallyPartyName: string, crmInstituteName: string) => {
    setSavingParty(tallyPartyName);
    try {
      const res = await fetch("/api/tally/mapping", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tally_party_name: tallyPartyName,
          crm_institute_name: crmInstituteName || null,
        }),
      });
      if (res.ok) {
        await onRefresh();
      }
    } finally {
      setSavingParty(null);
    }
  };

  const handleDeleteOldPeriod = async () => {
    if (!periodToDelete) return;
    if (
      !window.confirm(
        `Delete all Tally ledger rows for period "${periodToDelete}"? Latest uploaded period snapshots will remain intact.`
      )
    ) {
      return;
    }
    setDeletingPeriod(true);
    try {
      const res = await fetch(`/api/tally?period=${encodeURIComponent(periodToDelete)}`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (res.ok) {
        if (selectedPeriod === periodToDelete) {
          setSelectedPeriod("ALL");
        }
        await onRefresh();
      }
    } finally {
      setDeletingPeriod(false);
    }
  };

  const handleExportCSV = () => {
    downloadCSV(
      `EMSURG_Tally_Reconciliation_${activePeriod.replace(/\s+/g, "_")}.csv`,
      [
        "Period",
        "Zone",
        "Tally Party Name",
        "Mapped CRM Institute",
        "Opening Balance (INR)",
        "Tally Billed / Debit (INR)",
        "Daily Sales CRM Billed (INR)",
        "Variance (Tally - CRM)",
        "Tally Collected / Credit (INR)",
        "Official Closing Due (INR)",
      ],
      reconciledRows.map((r) => [
        r.period_label,
        r.zone_group,
        r.tally_party_name,
        r.crm_institute_name || "Unmapped",
        r.opening_balance,
        r.debit_billed,
        r.crmBilled,
        r.variance,
        r.credit_collected,
        r.closing_balance,
      ])
    );
  };

  if (ledgers.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
          <Landmark className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Tally Accounts & Reconciliation</h1>
        <p className="text-sm text-slate-500 max-w-lg mx-auto">
          No Tally debtor ledger data has been uploaded yet. Upload your multi-sheet Tally Group Summary Excel export (<code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">with opening debtors (1).xlsx</code>) to reconcile official Tally balances against your Daily Sales CRM.
        </p>
        <button
          type="button"
          onClick={onUploadTally}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm cursor-pointer"
        >
          <FileUp className="w-4 h-4" /> Upload Tally Debtors Excel (Lane B)
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Landmark className="w-6 h-6 text-sky-600" />
            Tally Accounts & Reconciliation
          </h1>
          <p className="text-sm text-slate-500">
            Official Tally Sundry Debtors (Opening, Debit, Credit, Closing Due) reconciled party-by-party against Daily Sales CRM
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 no-print w-full sm:w-auto">
          {periods.length >= 1 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                value={activePeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
              >
                {periods.length > 1 && <option value="ALL">All Periods (Latest Snapshot)</option>}
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              {periodToDelete && (
                <button
                  type="button"
                  disabled={deletingPeriod}
                  onClick={handleDeleteOldPeriod}
                  title={`Delete Tally rows for period: ${periodToDelete}`}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-xs font-semibold text-rose-700 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingPeriod
                    ? "Deleting..."
                    : activePeriod !== "ALL"
                    ? `Delete Period`
                    : `Delete Old Period (${periodToDelete})`}
                </button>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 sm:flex gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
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
          <button
            type="button"
            onClick={onUploadTally}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <FileUp className="w-4 h-4" /> Upload Tally Excel
          </button>
        </div>
      </div>

      {/* Top KPI Strip (Official Tally Numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Opening Receivables</div>
          <div title={formatINR(kpis.opening)} className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums break-words truncate mt-1">
            {formatINR(kpis.opening)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">{periodLedgers.length} Tally ledgers</div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Period Billed (Debit)</div>
          <div title={formatINR(kpis.debit)} className="text-lg sm:text-xl font-bold text-teal-800 tabular-nums break-words truncate mt-1">
            {formatINR(kpis.debit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">Official Tally sales</div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Period Collected (Credit)</div>
          <div title={formatINR(kpis.credit)} className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums break-words truncate mt-1">
            {formatINR(kpis.credit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">Receipts & Cr notes</div>
        </div>
        <div className="min-w-0 bg-rose-50/60 rounded-xl border border-rose-200 p-4">
          <div className="text-[11px] font-bold uppercase text-rose-700 truncate">Official Closing Due</div>
          <div title={formatINR(kpis.closing)} className="text-lg sm:text-xl font-bold text-rose-800 tabular-nums break-words truncate mt-1">
            {formatINR(kpis.closing)}
          </div>
          <div className="text-[11px] text-rose-600 mt-0.5 truncate">
            {kpis.unmapped > 0 ? `${kpis.unmapped} unmapped parties` : "All parties mapped"}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4 sm:col-span-2 lg:col-span-4 xl:col-span-1">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Collection Ratio</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1">
            {formatPercent(kpis.collectionRatio)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {formatPercent(kpis.totalPoolRatio)} of Opening+Debit
          </div>
        </div>
      </div>

      {/* Zone / Group Breakdown Chart & Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 print-break-inside-avoid">
        <div className="min-w-0 xl:col-span-6 bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="text-base font-bold text-slate-900">Zone / Group Performance (Tally)</h2>
            <p className="text-xs text-slate-500">Billed (Debit), Collected (Credit) & Closing Due by Tally Zone</p>
          </div>
          <div className="w-full h-72 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="shortZone"
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                  height={48}
                />
                <YAxis
                  tickFormatter={(v) => formatINR(Number(v), true)}
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  width={56}
                />
                <Tooltip
                  formatter={(v, name) => [formatINR(Number(v)), String(name)]}
                  contentStyle={{ borderRadius: "0.75rem", borderColor: "#e2e8f0", fontSize: "12px" }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="debit" name="Billed (Debit)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="credit" name="Collected (Credit)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="closing" name="Closing Due" fill="#e11d48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 xl:col-span-6 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-bold text-slate-900">Zone-Wise Tally Receivables Summary</h2>
          </div>
          <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50/50">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Zone / Group</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Parties</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Opening</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Debit</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Credit</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Closing Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {zoneBreakdown.map((z) => (
                  <tr
                    key={z.zone_group}
                    onClick={() => setZoneFilter(z.zone_group === zoneFilter ? "ALL" : z.zone_group)}
                    className={`cursor-pointer transition-colors ${
                      zoneFilter === z.zone_group ? "bg-sky-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="py-2.5 px-3 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{z.shortZone}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{z.parties}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {formatINR(z.opening)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-teal-800 whitespace-nowrap">
                      {formatINR(z.debit)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {formatINR(z.credit)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-rose-700 whitespace-nowrap">
                      {formatINR(z.closing)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-900 text-white font-bold">
                  <td className="py-2.5 px-3 sticky left-0 bg-slate-900 z-10 whitespace-nowrap">TOTAL</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{periodLedgers.length}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{formatINR(kpis.opening)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-teal-300 whitespace-nowrap">{formatINR(kpis.debit)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-emerald-300 whitespace-nowrap">
                    {formatINR(kpis.credit)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-rose-300 whitespace-nowrap">{formatINR(kpis.closing)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Party-Wise Reconciliation Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-600 shrink-0" />
              Party-Wise Reconciliation (Tally Official vs. Daily Sales CRM)
            </h2>
            <p className="text-xs text-slate-500">
              Map unlinked Tally parties to CRM institutes once—mappings persist in <code className="bg-slate-100 px-1 rounded">party_name_mappings</code> for all future uploads.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 no-print w-full lg:w-auto">
            <div className="relative w-full sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party or institute..."
                className="w-full min-h-[44px] sm:min-h-0 h-9 pl-8 pr-3 rounded-lg border border-slate-300 text-sm sm:text-xs focus:outline-none focus:border-sky-600"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex gap-2">
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold"
              >
                <option value="ALL">All Zones</option>
                {zoneBreakdown.map((z) => (
                  <option key={z.zone_group} value={z.zone_group}>
                    {z.shortZone}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "ALL" | "UNMAPPED" | "VARIANCE")}
                className="min-h-[44px] sm:min-h-0 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold"
              >
                <option value="ALL">All Parties ({periodLedgers.length})</option>
                <option value="UNMAPPED">Unmapped Only ({kpis.unmapped})</option>
                <option value="VARIANCE">With Variance Only</option>
              </select>
            </div>
          </div>
        </div>

        <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3 whitespace-nowrap">Zone</th>
                <th className="py-3 px-3 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Tally Party Name</th>
                <th className="py-3 px-3 whitespace-nowrap">Map to CRM Institute</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Opening (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Tally Debit (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">CRM Billed (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Variance (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Tally Credit (₹)</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Closing Due (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reconciledRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No Tally party records match the current filters.
                  </td>
                </tr>
              ) : (
                reconciledRows.map((r) => {
                  const hasVariance = Math.abs(r.variance) >= 1;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{r.shortZone}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{r.tally_party_name}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <select
                            disabled={savingParty === r.tally_party_name}
                            value={r.crm_institute_name ?? ""}
                            onChange={(e) => handleSaveMapping(r.tally_party_name, e.target.value)}
                            className={`h-8 px-2 rounded-lg border text-xs font-medium max-w-[210px] ${
                              r.crm_institute_name
                                ? "border-emerald-300 bg-emerald-50/40 text-emerald-900"
                                : "border-amber-300 bg-amber-50/60 text-amber-900"
                            }`}
                          >
                            <option value="">Map to CRM Institute...</option>
                            {r.crm_institute_name && !crmInstitutes.includes(r.crm_institute_name) && (
                              <option value={r.crm_institute_name}>{r.crm_institute_name}</option>
                            )}
                            {crmInstitutes.map((inst) => (
                              <option key={inst} value={inst}>
                                {inst}
                              </option>
                            ))}
                          </select>
                          {r.crm_institute_name && (
                            <button
                              type="button"
                              onClick={() => onOpenInstituteLedger(r.crm_institute_name!)}
                              title="Open CRM Party Ledger"
                              className="text-[11px] font-semibold text-teal-700 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Ledger
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {formatINR(r.opening_balance)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatINR(r.debit_billed)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-teal-800 whitespace-nowrap">
                        {r.crm_institute_name ? formatINR(r.crmBilled) : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        {!r.crm_institute_name ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold text-[11px]">
                            <AlertTriangle className="w-3 h-3" /> Unmapped
                          </span>
                        ) : hasVariance ? (
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full font-bold text-[11px] ${
                              r.variance > 0
                                ? "bg-rose-50 text-rose-700"
                                : "bg-sky-50 text-sky-800"
                            }`}
                          >
                            {r.variance > 0 ? "+" : ""}
                            {formatINR(r.variance)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" /> ₹0
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatINR(r.credit_collected)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-bold whitespace-nowrap ${
                          r.closing_balance > 0 ? "text-rose-700" : "text-slate-500"
                        }`}
                      >
                        {formatINR(r.closing_balance)}
                      </td>
                    </tr>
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

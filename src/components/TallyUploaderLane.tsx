"use client";

import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from "lucide-react";
import { formatINR } from "@/lib/format";
import {
  ExtractedTallyRow,
  parseTallyWorkbook,
  TallyZoneSummary,
} from "@/lib/tallyExtractor";
import { ConfigItem, InvoiceRecord, PartyNameMapping } from "@/lib/types";

interface TallyUploaderLaneProps {
  invoices: InvoiceRecord[];
  configItems: ConfigItem[];
  partyMappings: PartyNameMapping[];
  onImportDone: () => Promise<void>;
  onNavigateTallyTab?: () => void;
}

export function TallyUploaderLane({
  invoices,
  configItems,
  partyMappings,
  onImportDone,
  onNavigateTallyTab,
}: TallyUploaderLaneProps) {
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ExtractedTallyRow[]>([]);
  const [zoneSummaries, setZoneSummaries] = useState<TallyZoneSummary[]>([]);
  const [periodLabel, setPeriodLabel] = useState("1-Apr-26 to 31-Oct-26");
  const [zoneFilter, setZoneFilter] = useState("ALL");
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<{
    upsertedCount: number;
    mappingsSaved: number;
  } | null>(null);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCommitResult(null);
    setFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const parsed = parseTallyWorkbook(wb, crmInstitutes, partyMappings);
      if (parsed.rows.length === 0) {
        setError(
          "No Tally party rows detected. Ensure the workbook contains Particulars, Opening Balance, Debit, Credit, and Closing Balance columns."
        );
      }
      setRows(parsed.rows);
      setZoneSummaries(parsed.zoneSummaries);
      setPeriodLabel(parsed.detectedPeriod);
      setZoneFilter("ALL");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse Tally Excel file");
    }
  };

  const stats = useMemo(() => {
    let opening = 0;
    let debit = 0;
    let credit = 0;
    let closing = 0;
    let mappedCount = 0;

    for (const r of rows) {
      opening += r.opening_balance;
      debit += r.debit_billed;
      credit += r.credit_collected;
      closing += r.closing_balance;
      if (r.crm_institute_name) mappedCount++;
    }

    return {
      totalZones: zoneSummaries.length,
      totalParties: rows.length,
      mappedCount,
      unmappedCount: rows.length - mappedCount,
      opening,
      debit,
      credit,
      closing,
    };
  }, [rows, zoneSummaries]);

  const visibleRows = useMemo(
    () => (zoneFilter === "ALL" ? rows : rows.filter((r) => r.zone_group === zoneFilter)),
    [rows, zoneFilter]
  );

  const handleMappingChange = (id: string, crmName: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              crm_institute_name: crmName || null,
              match_source: crmName ? "saved" : "unmapped",
            }
          : r
      )
    );
  };

  const handleCommit = async () => {
    if (rows.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const payload = rows.map((r) => ({
        period_label: periodLabel.trim() || r.period_label,
        zone_group: r.zone_group,
        tally_party_name: r.tally_party_name,
        crm_institute_name: r.crm_institute_name,
        opening_balance: r.opening_balance,
        debit_billed: r.debit_billed,
        credit_collected: r.credit_collected,
        closing_balance: r.closing_balance,
      }));

      const res = await fetch("/api/tally", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Tally ledgers");
      setCommitResult(data);
      await onImportDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Tally ledgers");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-sky-600" />
            Lane B: Tally Group Summary Excel Importer (Sundry Debtors)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Parses multi-sheet Tally exports (<code className="bg-slate-100 px-1 rounded">with opening debtors (1).xlsx</code>) across all Zone/Group tabs, skips Grand Totals, and auto-matches parties to CRM institutes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-8">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Select Tally Group Summary Workbook (.xlsx / .xls)
          </label>
          <label className="flex items-center justify-center gap-2.5 h-24 rounded-xl border-2 border-dashed border-slate-300 hover:border-sky-500 bg-slate-50/70 hover:bg-sky-50/30 transition-colors cursor-pointer px-4 text-center">
            <Upload className="w-5 h-5 text-sky-600 shrink-0" />
            <div className="text-left">
              <div className="text-xs font-semibold text-slate-800">
                {fileName ? `Loaded: ${fileName}` : "Click to upload Tally Debtors Excel (e.g. with opening debtors (1).xlsx)"}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Auto-detects East, North, North East, South, West Zone & Debtors Dialysis tabs
              </div>
            </div>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        <div className="md:col-span-4 space-y-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Detected Tally Period Label
            </label>
            <input
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="e.g. 1-Apr-26 to 31-Oct-26"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>
          {zoneSummaries.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Filter Preview by Zone
              </label>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                <option value="ALL">All Zones ({rows.length} parties)</option>
                {zoneSummaries.map((z) => (
                  <option key={z.zone_group} value={z.zone_group}>
                    {z.zone_group} ({z.partyCount})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {commitResult && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-bold flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Tally Debtors Upserted to Supabase!
            </div>
            <div>
              Saved <strong>{commitResult.upsertedCount}</strong> party ledger records into{" "}
              <code className="bg-emerald-100 px-1 rounded">tally_debtor_ledgers</code> and{" "}
              <strong>{commitResult.mappingsSaved}</strong> party mappings into{" "}
              <code className="bg-emerald-100 px-1 rounded">party_name_mappings</code>.
            </div>
          </div>
          {onNavigateTallyTab && (
            <button
              type="button"
              onClick={onNavigateTallyTab}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              Open Tally Reconciliation <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-4">
          {/* Preview Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 bg-slate-900 text-white p-3.5 rounded-xl">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Total Zones</div>
              <div className="text-base font-bold tabular-nums">{stats.totalZones}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Total Parties</div>
              <div className="text-base font-bold tabular-nums truncate">
                {stats.totalParties}{" "}
                <span className="text-[11px] font-normal text-teal-300">({stats.mappedCount} matched)</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Opening Balance</div>
              <div title={formatINR(stats.opening)} className="text-base font-bold tabular-nums truncate">{formatINR(stats.opening)}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Tally Billed (Debit)</div>
              <div title={formatINR(stats.debit)} className="text-base font-bold text-teal-300 tabular-nums truncate">{formatINR(stats.debit)}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Tally Collected (Credit)</div>
              <div title={formatINR(stats.credit)} className="text-base font-bold text-emerald-300 tabular-nums truncate">{formatINR(stats.credit)}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Official Closing Due</div>
              <div title={formatINR(stats.closing)} className="text-base font-bold text-rose-300 tabular-nums truncate">{formatINR(stats.closing)}</div>
            </div>
          </div>

          {/* Zone Pills */}
          <div className="flex flex-wrap gap-2">
            {zoneSummaries.map((z) => (
              <div
                key={z.zone_group}
                className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-2"
              >
                <span className="font-bold text-slate-800">{z.shortZone}</span>
                <span className="text-slate-500">({z.partyCount} parties)</span>
                <span className="font-bold text-rose-700 tabular-nums">{formatINR(z.closing_balance)} due</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Review auto-matched CRM institutes or link unmapped parties below before committing.
            </div>
            <button
              type="button"
              disabled={committing}
              onClick={handleCommit}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer w-full sm:w-auto shrink-0"
            >
              {committing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Syncing to Supabase...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" /> Commit Tally Ledgers to Supabase
                </>
              )}
            </button>
          </div>

          <div className="max-h-[420px] w-full overflow-auto -mx-3 px-3 sm:mx-0 sm:px-0 rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 whitespace-nowrap">Zone / Group</th>
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Tally Party Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">CRM Institute Mapping</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Opening (₹)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Debit / Billed (₹)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Credit / Coll (₹)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Closing Due (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{r.zone_group}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{r.tally_party_name}</td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={r.crm_institute_name ?? ""}
                          onChange={(e) => handleMappingChange(r.id, e.target.value)}
                          className={`h-7 px-2 rounded border text-[11px] font-medium max-w-[210px] ${
                            r.crm_institute_name
                              ? "border-emerald-300 bg-emerald-50/40 text-emerald-900"
                              : "border-amber-300 bg-amber-50/50 text-amber-900"
                          }`}
                        >
                          <option value="">— Unmapped —</option>
                          {r.crm_institute_name && !crmInstitutes.includes(r.crm_institute_name) && (
                            <option value={r.crm_institute_name}>{r.crm_institute_name}</option>
                          )}
                          {crmInstitutes.map((inst) => (
                            <option key={inst} value={inst}>
                              {inst}
                            </option>
                          ))}
                        </select>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.match_source === "unmapped"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-teal-100 text-teal-800"
                          }`}
                        >
                          {r.match_source}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {formatINR(r.opening_balance)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatINR(r.debit_billed)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {formatINR(r.credit_collected)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right tabular-nums font-bold whitespace-nowrap ${
                        r.closing_balance > 0 ? "text-rose-700" : "text-slate-500"
                      }`}
                    >
                      {formatINR(r.closing_balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

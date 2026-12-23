"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Layers, Building2, Stethoscope, Package, Activity } from "lucide-react";
import {
  computeDoctorAnalytics,
  computeInstituteAnalytics,
  computeProductAnalytics,
} from "@/lib/analytics";
import { DIVISIONS, formatINR, formatPercent } from "@/lib/format";
import { inferItemDivision } from "@/lib/normalize";
import { DivisionName, InvoiceRecord } from "@/lib/types";

interface DivisionDashboardViewProps {
  invoices: InvoiceRecord[];
  activeDivision: DivisionName;
  onChangeDivision: (div: DivisionName) => void;
  onOpenInstituteLedger: (instituteId: string) => void;
}

const DIVISION_META: Record<DivisionName, { subtitle: string; badge: string }> = {
  Arthroscopy: {
    subtitle: "Smith & Nephew, Osteocare, Local, MJ Surgical & Euroscrew — Sports Medicine, Shoulder & Knee",
    badge: "bg-teal-600",
  },
  Bonesurg: {
    subtitle: "Bonesurg Trauma Plates, Bone Substitutes & Joint Fixation Systems",
    badge: "bg-sky-600",
  },
  NPWT: {
    subtitle: "NPWT & Cell Surg — PICO, RENASYS Canisters & Negative Pressure Wound Therapy Kits",
    badge: "bg-amber-500",
  },
  Dialysis: {
    subtitle: "Fluid, DC, Fresenius, Dialysis, Consumables, Raw Material, Nipro & B. Braun — Renal Care",
    badge: "bg-violet-600",
  },
  MDL: {
    subtitle: "Needle, Medicine & MDL Interventional Speciality Lines",
    badge: "bg-rose-600",
  },
  Spine: {
    subtitle: "Tecres, Teknimed, Kypho & Cure Surgicals — Vertebroplasty, Kyphoplasty & Spine Cement",
    badge: "bg-indigo-600",
  },
  Others: {
    subtitle: "Medbone, Extra & Miscellaneous Surgical / Ancillary Lines",
    badge: "bg-slate-700",
  },
};

export function DivisionDashboardView({
  invoices,
  activeDivision,
  onChangeDivision,
  onOpenInstituteLedger,
}: DivisionDashboardViewProps) {
  const [showAllDoctors, setShowAllDoctors] = useState(false);
  const [showAllInstitutes, setShowAllInstitutes] = useState(false);

  useEffect(() => {
    setShowAllDoctors(false);
    setShowAllInstitutes(false);
  }, [activeDivision]);

  const divInvoices = useMemo(
    () => invoices.filter((i) => i.division === activeDivision),
    [invoices, activeDivision]
  );

  const stats = useMemo(() => {
    let billed = 0;
    let collected = 0;
    let due = 0;
    let doctorPayout = 0;
    let doctorPayoutPaid = 0;
    let doctorPayoutPending = 0;
    let units = 0;
    for (const inv of divInvoices) {
      billed += inv.net_total;
      collected += inv.paid_amount;
      due += inv.pending_due;
      const p = Number(inv.doctor_payout || 0);
      doctorPayout += p;
      if (p > 0) {
        if (inv.doctor_payout_status === "paid") doctorPayoutPaid += p;
        else doctorPayoutPending += p;
      }
      for (const it of inv.items) {
        if (inferItemDivision(it, inv.division) === activeDivision) {
          units += Number(it.qty || 0);
        }
      }
    }
    return {
      billed,
      collected,
      due,
      doctorPayout,
      doctorPayoutPaid,
      doctorPayoutPending,
      units,
      cases: divInvoices.length,
      efficiency: billed > 0 ? (collected / billed) * 100 : 0,
    };
  }, [divInvoices]);

  const allDoctors = useMemo(() => computeDoctorAnalytics(divInvoices), [divInvoices]);
  const allInstitutes = useMemo(() => computeInstituteAnalytics(divInvoices), [divInvoices]);
  const visibleDoctors = showAllDoctors ? allDoctors : allDoctors.slice(0, 10);
  const visibleInstitutes = showAllInstitutes ? allInstitutes : allInstitutes.slice(0, 10);
  const productStats = useMemo(
    () => computeProductAnalytics(divInvoices, { divisionFilter: activeDivision }),
    [divInvoices, activeDivision]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-teal-600" />
            Division Dashboard — {activeDivision}
          </h1>
          <p className="text-sm text-slate-500">{DIVISION_META[activeDivision].subtitle}</p>
        </div>

        {/* Division Switcher */}
        <div className="flex flex-wrap bg-white border border-slate-200 rounded-xl p-1 shadow-2xs gap-1 w-full sm:w-auto">
          {DIVISIONS.map((div) => (
            <button
              key={div}
              type="button"
              onClick={() => onChangeDivision(div)}
              className={`min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeDivision === div
                  ? `${DIVISION_META[div].badge} text-white shadow-2xs`
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {div}
            </button>
          ))}
        </div>
      </div>

      {/* Division KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Division Billed</div>
          <div title={formatINR(stats.billed)} className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums break-words truncate mt-1">
            {formatINR(stats.billed)}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Collected</div>
          <div title={formatINR(stats.collected)} className="text-lg sm:text-xl font-bold text-emerald-700 tabular-nums break-words truncate mt-1">
            {formatINR(stats.collected)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">{formatPercent(stats.efficiency)} efficiency</div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Pending Due</div>
          <div title={formatINR(stats.due)} className="text-lg sm:text-xl font-bold text-rose-700 tabular-nums break-words truncate mt-1">
            {formatINR(stats.due)}
          </div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Doctor Payouts</div>
          <div title={formatINR(stats.doctorPayout)} className="text-lg sm:text-xl font-bold text-violet-700 tabular-nums break-words truncate mt-1">
            {formatINR(stats.doctorPayout)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">Pending {formatINR(stats.doctorPayoutPending, true)}</div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Units Sold</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1">{stats.units.toLocaleString("en-IN")}</div>
        </div>
        <div className="min-w-0 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400 truncate">Surgical Cases</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1">{stats.cases.toLocaleString("en-IN")}</div>
        </div>
      </div>

      {/* Manufacturer & Case Type Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
            <Package className="w-4 h-4 text-teal-600" />
            Manufacturer Mix ({activeDivision})
          </h2>
          {productStats.byManufacturer.length === 0 ? (
            <p className="text-xs text-slate-500">No entries recorded for this division yet.</p>
          ) : (
            <div className="space-y-3">
              {productStats.byManufacturer.map((m) => (
                <div key={m.manufacturerId}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-800">
                      {m.manufacturerName}{" "}
                      <span className="text-slate-400 font-normal">({m.unitsSold} units)</span>
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatINR(m.revenue)} ({formatPercent(m.sharePercent)})
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 rounded-full"
                      style={{ width: `${Math.max(2, m.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-sky-600" />
            Case Type Mix ({activeDivision})
          </h2>
          <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-2 px-2 text-left sticky left-0 bg-white z-10 whitespace-nowrap">Case Type</th>
                  <th className="py-2 px-2 text-right whitespace-nowrap">Cases</th>
                  <th className="py-2 px-2 text-right whitespace-nowrap">Units</th>
                  <th className="py-2 px-2 text-right whitespace-nowrap">Billed (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productStats.byCaseType.map((c) => (
                  <tr key={c.caseTypeId}>
                    <td className="py-2 px-2 font-semibold text-slate-800 sticky left-0 bg-white z-10 whitespace-nowrap">{c.caseTypeName}</td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{c.casesCount}</td>
                    <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{c.unitsSold}</td>
                    <td className="py-2 px-2 text-right font-bold tabular-nums whitespace-nowrap">{formatINR(c.billed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Top Doctors & Top Institutes Leaderboards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-teal-600" />
              <h2 className="text-sm font-bold text-slate-900">
                {showAllDoctors ? "All Doctors" : "Top Doctors"} — {activeDivision}
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                ({visibleDoctors.length} of {allDoctors.length})
              </span>
            </div>
            {allDoctors.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllDoctors((v) => !v)}
                className="min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-teal-700 cursor-pointer"
              >
                {showAllDoctors ? "Show Top 10" : `Show All Doctors (${allDoctors.length})`}
              </button>
            )}
          </div>
          <div className={`w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 ${showAllDoctors ? "max-h-[460px] overflow-y-auto" : ""}`}>
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_rgba(241,245,249,1)]">
                <tr className="border-b border-slate-100 text-slate-500 text-[11px] uppercase bg-white">
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">#</th>
                  <th className="py-2.5 px-4 text-left sticky left-0 bg-white z-20 whitespace-nowrap">Doctor</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Cases</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Units</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Billed (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleDoctors.map((d, idx) => (
                  <tr key={d.doctorId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-4 sticky left-0 bg-white z-10">
                      <div className="font-semibold text-slate-900 whitespace-nowrap">{d.doctorName}</div>
                      <div className="text-[11px] text-slate-400 whitespace-nowrap">{d.topCaseType} • {d.topInstitute}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{d.casesCount}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{d.unitsSold}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(d.billed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-600" />
              <h2 className="text-sm font-bold text-slate-900">
                {showAllInstitutes ? "All Institutes" : "Top Institutes"} — {activeDivision}
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                ({visibleInstitutes.length} of {allInstitutes.length})
              </span>
            </div>
            {allInstitutes.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllInstitutes((v) => !v)}
                className="min-h-[36px] sm:min-h-0 px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-sky-700 cursor-pointer"
              >
                {showAllInstitutes ? "Show Top 10" : `Show All Institutes (${allInstitutes.length})`}
              </button>
            )}
          </div>
          <div className={`w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 ${showAllInstitutes ? "max-h-[460px] overflow-y-auto" : ""}`}>
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_rgba(241,245,249,1)]">
                <tr className="border-b border-slate-100 text-slate-500 text-[11px] uppercase bg-white">
                  <th className="py-2.5 px-4 text-left whitespace-nowrap">#</th>
                  <th className="py-2.5 px-4 text-left sticky left-0 bg-white z-20 whitespace-nowrap">Institute / Hospital</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Units</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Billed (₹)</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Due (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleInstitutes.map((inst, idx) => (
                  <tr
                    key={inst.instituteId}
                    onClick={() => onOpenInstituteLedger(inst.instituteId)}
                    className="hover:bg-teal-50/40 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-semibold text-teal-800 hover:underline sticky left-0 bg-white z-10 whitespace-nowrap">
                      {inst.instituteName}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{inst.unitsSold}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(inst.billed)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                      {formatINR(inst.due)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

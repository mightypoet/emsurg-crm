"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR, formatPercent } from "@/lib/format";
import { DivisionName, MonthlyMetric } from "@/lib/types";

interface MonthlyChartProps {
  monthly: MonthlyMetric[];
}

export function MonthlyRevenueCollectionChart({ monthly }: MonthlyChartProps) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            dataKey="shortLabel"
            tick={{ fontSize: 10, fill: "#64748b" }}
            angle={-28}
            textAnchor="end"
            interval={0}
            height={46}
          />
          <YAxis
            tickFormatter={(v) => formatINR(Number(v), true)}
            tick={{ fontSize: 10, fill: "#64748b" }}
            width={54}
          />
          <Tooltip
            formatter={(val, name) => [formatINR(Number(val)), String(name)]}
            contentStyle={{ borderRadius: "0.75rem", borderColor: "#e2e8f0", fontSize: "12px" }}
          />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <Bar dataKey="billed" name="Billed (Net ₹)" fill="#0f766e" radius={[4, 4, 0, 0]} />
          <Bar dataKey="collected" name="Collected (₹)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface DivisionSplitProps {
  divisions: {
    division: DivisionName;
    billed: number;
    collected: number;
    due: number;
    sharePercent: number;
    invoiceCount: number;
  }[];
  onSelectDivision?: (division: DivisionName) => void;
}

const DIV_COLORS: Record<DivisionName, { stroke: string; bg: string; badge: string }> = {
  Arthroscopy: { stroke: "#0f766e", bg: "bg-teal-600", badge: "bg-teal-50 text-teal-800 border-teal-200" },
  Bonesurg: { stroke: "#0284c7", bg: "bg-sky-600", badge: "bg-sky-50 text-sky-800 border-sky-200" },
  NPWT: { stroke: "#f59e0b", bg: "bg-amber-500", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  Dialysis: { stroke: "#7c3aed", bg: "bg-violet-600", badge: "bg-violet-50 text-violet-800 border-violet-200" },
  MDL: { stroke: "#e11d48", bg: "bg-rose-600", badge: "bg-rose-50 text-rose-800 border-rose-200" },
  Spine: { stroke: "#4f46e5", bg: "bg-indigo-600", badge: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  Others: { stroke: "#475569", bg: "bg-slate-600", badge: "bg-slate-100 text-slate-800 border-slate-300" },
};

export function DivisionSplitChart({ divisions, onSelectDivision }: DivisionSplitProps) {
  const total = divisions.reduce((s, d) => s + d.billed, 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 150 150" className="w-40 h-40 -rotate-90">
          <circle cx="75" cy="75" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="18" />
          {total > 0 &&
            divisions.map((d) => {
              const frac = d.billed / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={d.division}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke={DIV_COLORS[d.division].stroke}
                  strokeWidth="18"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-500 cursor-pointer"
                  onClick={() => onSelectDivision?.(d.division)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">FY Total</span>
          <span className="text-sm font-bold text-slate-900 tabular-nums">{formatINR(total, true)}</span>
        </div>
      </div>

      <div className="flex-1 w-full min-w-0 space-y-2.5">
        {divisions.map((d) => (
          <button
            key={d.division}
            type="button"
            onClick={() => onSelectDivision?.(d.division)}
            className="w-full min-h-[44px] text-left p-2.5 rounded-lg border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs mb-1">
              <span className="font-semibold text-slate-800 flex items-center gap-2 min-w-0">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${DIV_COLORS[d.division].bg}`} />
                <span className="truncate">{d.division}</span>
                <span className="text-slate-400 font-normal shrink-0">({d.invoiceCount})</span>
              </span>
              <span className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                {formatINR(d.billed)} ({formatPercent(d.sharePercent)})
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${DIV_COLORS[d.division].bg} rounded-full`}
                style={{ width: `${Math.max(2, d.sharePercent)}%` }}
              />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

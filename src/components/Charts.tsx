"use client";

import React, { useState } from "react";
import { formatINR, formatPercent } from "@/lib/format";
import { DivisionName, MonthlyMetric } from "@/lib/types";

interface MonthlyChartProps {
  monthly: MonthlyMetric[];
}

export function MonthlyRevenueCollectionChart({ monthly }: MonthlyChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = Math.max(
    100000,
    ...monthly.map((m) => Math.max(m.billed, m.collected))
  );

  // Round up nice axis top
  const stepUnit = maxVal > 1000000 ? 200000 : 100000;
  const axisMax = Math.ceil(maxVal / stepUnit) * stepUnit;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(axisMax * r));

  return (
    <div className="relative w-full">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-teal-600 inline-block" />
            Billed (Net ₹)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-sky-500 inline-block" />
            Collected (₹)
          </span>
        </div>
        {hoveredIdx !== null && monthly[hoveredIdx] && (
          <div className="text-xs bg-slate-900 text-white px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-3 tabular-nums">
            <span className="font-semibold text-teal-300">{monthly[hoveredIdx].financialMonth}</span>
            <span>Billed: {formatINR(monthly[hoveredIdx].billed)}</span>
            <span>Collected: {formatINR(monthly[hoveredIdx].collected)}</span>
            <span className="text-amber-300">Due: {formatINR(monthly[hoveredIdx].due)}</span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox="0 0 760 250" className="w-full min-w-[600px] h-60 select-none">
          {/* Horizontal grid lines */}
          {ticks.map((t, i) => {
            const y = 210 - (t / axisMax) * 180;
            return (
              <g key={i}>
                <line x1={62} y1={y} x2={745} y2={y} stroke="#e2e8f0" strokeDasharray={i === 0 ? undefined : "3 3"} />
                <text x={54} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
                  {formatINR(t, true)}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {monthly.map((m, idx) => {
            const groupW = (745 - 70) / monthly.length;
            const xBase = 70 + idx * groupW;
            const barW = Math.min(18, groupW * 0.32);
            const hBilled = (m.billed / axisMax) * 180;
            const hCollected = (m.collected / axisMax) * 180;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={m.monthKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect
                    x={xBase + 2}
                    y={22}
                    width={groupW - 4}
                    height={190}
                    rx={6}
                    fill="#f1f5f9"
                  />
                )}
                {/* Billed Bar */}
                <rect
                  x={xBase + groupW / 2 - barW - 2}
                  y={210 - hBilled}
                  width={barW}
                  height={Math.max(0, hBilled)}
                  rx={3}
                  fill={isHovered ? "#0d9488" : "#0f766e"}
                />
                {/* Collected Bar */}
                <rect
                  x={xBase + groupW / 2 + 2}
                  y={210 - hCollected}
                  width={barW}
                  height={Math.max(0, hCollected)}
                  rx={3}
                  fill={isHovered ? "#0284c7" : "#0ea5e9"}
                />
                <text
                  x={xBase + groupW / 2}
                  y={228}
                  textAnchor="middle"
                  className={`text-[10px] ${isHovered ? "fill-slate-900 font-semibold" : "fill-slate-500"}`}
                >
                  {m.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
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

      <div className="flex-1 w-full space-y-3">
        {divisions.map((d) => (
          <button
            key={d.division}
            type="button"
            onClick={() => onSelectDivision?.(d.division)}
            className="w-full text-left p-2.5 rounded-lg border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-slate-800 flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${DIV_COLORS[d.division].bg}`} />
                {d.division}
                <span className="text-slate-400 font-normal">({d.invoiceCount} cases)</span>
              </span>
              <span className="font-bold text-slate-900 tabular-nums">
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

"use client";

import React, { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  ArrowUpDown,
  BarChart3,
  Check,
  Copy,
  Download,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  Sparkles,
  Table2,
} from "lucide-react";
import { AiAnalyticsResponse, AiChartType } from "@/lib/aiAnalytics";
import { downloadCSV, formatINR, formatPercent } from "@/lib/format";

const PIE_COLORS = [
  "#0f766e",
  "#0284c7",
  "#f59e0b",
  "#6366f1",
  "#e11d48",
  "#10b981",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
  "#ec4899",
];

type ViewMode = "bar" | "pie" | "line" | "table";

function defaultModeFromChart(type?: AiChartType): ViewMode {
  if (!type) return "table";
  if (type === "pie" || type === "donut") return "pie";
  if (type === "line") return "line";
  return "bar";
}

function formatCellValue(val: string | number | undefined, format?: "text" | "inr" | "number" | "percent"): string {
  if (val === undefined || val === null || val === "") return "—";
  if (format === "inr") return formatINR(Number(val));
  if (format === "percent") return formatPercent(Number(val));
  if (format === "number") return Number(val).toLocaleString("en-IN");
  return String(val);
}

interface AiChatVisualCardProps {
  response: AiAnalyticsResponse;
  onFollowUp: (question: string) => void;
}

export function AiChatVisualCard({ response, onFollowUp }: AiChatVisualCardProps) {
  const [viewMode, setViewMode] = useState<ViewMode>(() => defaultModeFromChart(response.chart?.type));
  const [copied, setCopied] = useState(false);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sortedRows = useMemo(() => {
    const rows = response.table?.rows ?? [];
    if (!sortKey) return rows;
    return [...rows].sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      const na = Number(va);
      const nb = Number(vb);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== "" && vb !== "") {
        return sortDir === "asc" ? na - nb : nb - na;
      }
      return sortDir === "asc"
        ? String(va ?? "").localeCompare(String(vb ?? ""))
        : String(vb ?? "").localeCompare(String(va ?? ""));
    });
  }, [response.table, sortKey, sortDir]);

  const handleToggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const handleDownloadCsv = () => {
    if (response.table && response.table.rows.length > 0) {
      const headers = response.table.columns.map((c) => c.label);
      const rows = response.table.rows.map((r) =>
        response.table!.columns.map((c) => r[c.key] ?? "")
      );
      if (response.table.totalsRow) {
        rows.push(response.table.columns.map((c) => response.table!.totalsRow![c.key] ?? ""));
      }
      downloadCSV("EMSURG_AI_Analytics.csv", headers, rows);
      return;
    }
    if (response.chart && response.chart.data.length > 0) {
      const keys = Object.keys(response.chart.data[0]);
      downloadCSV(
        "EMSURG_AI_Chart_Data.csv",
        keys,
        response.chart.data.map((d) => keys.map((k) => d[k] ?? ""))
      );
    }
  };

  const handleCopySummary = async () => {
    const kpiLines = (response.kpis ?? []).map((k) => `- ${k.label}: ${k.value}${k.subtext ? ` (${k.subtext})` : ""}`);
    const text = [
      response.answer,
      kpiLines.length > 0 ? "\nKey Metrics:\n" + kpiLines.join("\n") : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const chart = response.chart;
  const primarySeries = chart?.series[0];
  const valueFormatter = (v: unknown) => {
    const num = Number(v ?? 0);
    if (chart?.valueFormat === "inr") return formatINR(num);
    if (chart?.valueFormat === "percent") return formatPercent(num);
    return num.toLocaleString("en-IN");
  };
  const axisTickFormatter = (v: unknown) => {
    const num = Number(v ?? 0);
    if (chart?.valueFormat === "inr") return formatINR(num, true);
    if (chart?.valueFormat === "percent") return `${num}%`;
    return String(num);
  };

  const pieTotal = useMemo(() => {
    if (!chart || !primarySeries) return 0;
    return chart.data.reduce((s, d) => s + Number(d[primarySeries.key] || 0), 0);
  }, [chart, primarySeries]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
      {/* Top Answer & Action Strip */}
      <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-700">
            <Sparkles className="w-3.5 h-3.5" />
            {response.engine === "gemini" ? "Gemini AI • Grounded in Supabase" : "EMSURG AI • Live Supabase Data"}
          </span>

          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            {/* Chart Type Switcher */}
            {(chart || response.table) && (
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 mr-1">
                {chart && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewMode("bar")}
                      title="Bar Chart"
                      className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        viewMode === "bar" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <BarChart3 className="w-3 h-3" /> Bar
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("pie")}
                      title="Pie Chart"
                      className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        viewMode === "pie" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <PieChartIcon className="w-3 h-3" /> Pie
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("line")}
                      title="Line Graph"
                      className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        viewMode === "line" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <LineChartIcon className="w-3 h-3" /> Line
                    </button>
                  </>
                )}
                {response.table && (
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    title="Data Table"
                    className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 sm:px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      viewMode === "table" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Table2 className="w-3 h-3" /> Table
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copied ? "Copied" : "Copy Summary"}
            </button>

            {(response.table || chart) && (
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="min-h-[36px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="w-3 h-3" /> Download CSV
              </button>
            )}
          </div>
        </div>

        <p className="text-sm text-slate-800 leading-relaxed font-medium">{response.answer}</p>
      </div>

      {/* KPI Strip */}
      {response.kpis && response.kpis.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 sm:p-4 border-b border-slate-100">
          {response.kpis.map((kpi, idx) => {
            const valCls =
              kpi.tone === "emerald"
                ? "text-emerald-700"
                : kpi.tone === "rose"
                ? "text-rose-700"
                : kpi.tone === "amber"
                ? "text-amber-700"
                : kpi.tone === "teal"
                ? "text-teal-800"
                : "text-slate-900";
            return (
              <div key={idx} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                  {kpi.label}
                </div>
                <div title={kpi.value} className={`text-base font-bold tabular-nums mt-0.5 truncate ${valCls}`}>
                  {kpi.value}
                </div>
                {kpi.subtext && <div className="text-[11px] text-slate-500 mt-0.5 truncate">{kpi.subtext}</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* Visualization Area */}
      {chart && viewMode !== "table" && chart.data.length > 0 && (
        <div className="p-3.5 sm:p-4 border-b border-slate-100">
          <div className="text-xs font-bold text-slate-700 mb-3">{chart.title}</div>
          <div className="w-full h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              {viewMode === "pie" && primarySeries ? (
                <PieChart>
                  <Pie
                    data={chart.data}
                    dataKey={primarySeries.key}
                    nameKey={chart.xKey}
                    cx="50%"
                    cy="46%"
                    innerRadius={chart.type === "donut" ? 42 : 0}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {chart.data.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => {
                      const pct = pieTotal > 0 ? ((Number(val || 0) / pieTotal) * 100).toFixed(1) : "0";
                      return [`${valueFormatter(val)} (${pct}%)`, primarySeries.label];
                    }}
                    contentStyle={{ borderRadius: "0.75rem", borderColor: "#e2e8f0", fontSize: "12px" }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "11px" }}
                    formatter={(value) => {
                      const row = chart.data.find((d) => String(d[chart.xKey]) === String(value));
                      const val = row ? Number(row[primarySeries.key] || 0) : 0;
                      const pct = pieTotal > 0 ? ((val / pieTotal) * 100).toFixed(1) : "0";
                      return `${value} (${pct}%)`;
                    }}
                  />
                </PieChart>
              ) : viewMode === "line" ? (
                <LineChart data={chart.data} margin={{ top: 8, right: 8, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey={chart.xKey}
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    height={48}
                    tickFormatter={(v) => {
                      const s = String(v ?? "");
                      return s.length > 12 ? `${s.slice(0, 11)}…` : s;
                    }}
                  />
                  <YAxis tickFormatter={axisTickFormatter} tick={{ fontSize: 10, fill: "#64748b" }} width={54} />
                  <Tooltip
                    formatter={(val, name) => [valueFormatter(val), String(name)]}
                    contentStyle={{ borderRadius: "0.75rem", borderColor: "#e2e8f0", fontSize: "12px" }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {chart.series.map((s, idx) => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color || PIE_COLORS[idx % PIE_COLORS.length]}
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  ))}
                </LineChart>
              ) : (
                <BarChart data={chart.data} margin={{ top: 8, right: 8, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey={chart.xKey}
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    height={48}
                    tickFormatter={(v) => {
                      const s = String(v ?? "");
                      return s.length > 12 ? `${s.slice(0, 11)}…` : s;
                    }}
                  />
                  <YAxis tickFormatter={axisTickFormatter} tick={{ fontSize: 10, fill: "#64748b" }} width={54} />
                  <Tooltip
                    formatter={(val, name) => [valueFormatter(val), String(name)]}
                    contentStyle={{ borderRadius: "0.75rem", borderColor: "#e2e8f0", fontSize: "12px" }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {chart.series.map((s, idx) => (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.label}
                      stackId={chart.type === "stacked_bar" ? "stack" : undefined}
                      fill={s.color || PIE_COLORS[idx % PIE_COLORS.length]}
                      radius={chart.type === "stacked_bar" ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                    />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Sortable Drill-Down Table (Always shown when in table mode OR below chart for full drill-down) */}
      {response.table && response.table.rows.length > 0 && (
        <div className="w-full overflow-x-auto max-h-72">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-20">
              <tr className="text-[11px] font-bold uppercase text-slate-500">
                {response.table.columns.map((col, cIdx) => (
                  <th
                    key={col.key}
                    onClick={() => handleToggleSort(col.key)}
                    className={`py-2.5 px-3 cursor-pointer select-none hover:text-slate-900 whitespace-nowrap ${
                      cIdx === 0 ? "sticky left-0 bg-slate-50 z-30" : ""
                    } ${col.align === "right" ? "text-right" : "text-left"}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.label}
                      <ArrowUpDown className="w-3 h-3 opacity-50" />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-teal-50/30">
                  {response.table!.columns.map((col, cIdx) => (
                    <td
                      key={col.key}
                      className={`py-2 px-3 tabular-nums whitespace-nowrap ${
                        cIdx === 0 ? "sticky left-0 bg-white z-10" : ""
                      } ${
                        col.align === "right" ? "text-right font-medium" : "text-left font-semibold text-slate-800"
                      }`}
                    >
                      {formatCellValue(row[col.key], col.format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {response.table.totalsRow && (
              <tfoot>
                <tr className="bg-slate-900 text-white font-bold">
                  {response.table.columns.map((col, cIdx) => (
                    <td
                      key={col.key}
                      className={`py-2 px-3 tabular-nums whitespace-nowrap ${
                        cIdx === 0 ? "sticky left-0 bg-slate-900 z-10" : ""
                      } ${col.align === "right" ? "text-right" : "text-left"}`}
                    >
                      {formatCellValue(response.table!.totalsRow![col.key], col.format)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* Follow-up Prompts */}
      {response.followUps && response.followUps.length > 0 && (
        <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Follow-ups:</span>
          {response.followUps.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onFollowUp(q)}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 text-[11px] font-medium text-slate-700 hover:text-teal-800 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

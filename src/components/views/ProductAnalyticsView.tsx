"use client";

import React, { useMemo, useState } from "react";
import { Download, PackageSearch } from "lucide-react";
import { computeProductAnalytics } from "@/lib/analytics";
import { DIVISIONS, downloadCSV, formatINR, formatPercent } from "@/lib/format";
import { DivisionName, InvoiceRecord } from "@/lib/types";

interface ProductAnalyticsViewProps {
  invoices: InvoiceRecord[];
}

export function ProductAnalyticsView({ invoices }: ProductAnalyticsViewProps) {
  const [division, setDivision] = useState<string>("ALL");
  const [tab, setTab] = useState<"product" | "manufacturer" | "case">("product");

  const filteredInvoices = useMemo(
    () => (division === "ALL" ? invoices : invoices.filter((i) => i.division === division)),
    [invoices, division]
  );

  const analytics = useMemo(
    () =>
      computeProductAnalytics(filteredInvoices, {
        divisionFilter: division === "ALL" ? undefined : (division as DivisionName),
      }),
    [filteredInvoices, division]
  );

  const handleExport = () => {
    if (tab === "product") {
      downloadCSV(
        "EMSURG_Product_Sales.csv",
        ["Product Name", "Manufacturer", "Divisions", "Invoices", "Units Sold", "Revenue (INR)"],
        analytics.byProduct.map((p) => [
          p.productName,
          p.manufacturerName,
          p.divisions.join(" / "),
          p.invoiceCount,
          p.unitsSold,
          p.revenue,
        ])
      );
    } else if (tab === "manufacturer") {
      downloadCSV(
        "EMSURG_Manufacturer_Sales.csv",
        ["Manufacturer", "Invoices", "Units Sold", "Revenue (INR)", "Share %"],
        analytics.byManufacturer.map((m) => [
          m.manufacturerName,
          m.invoiceCount,
          m.unitsSold,
          m.revenue,
          m.sharePercent.toFixed(1),
        ])
      );
    } else {
      downloadCSV(
        "EMSURG_CaseType_Sales.csv",
        ["Case Type", "Cases Count", "Units Sold", "Billed (INR)", "Collected (INR)", "Due (INR)"],
        analytics.byCaseType.map((c) => [
          c.caseTypeName,
          c.casesCount,
          c.unitsSold,
          c.billed,
          c.collected,
          c.due,
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <PackageSearch className="w-6 h-6 text-teal-600" />
            Product & Brand Sales Analytics
          </h1>
          <p className="text-sm text-slate-500">
            Exact unit counts and revenue breakdown by Product SKU, Manufacturer, and Surgical Case Type
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-800"
          >
            <option value="ALL">All Divisions</option>
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" /> Export CSV
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap sm:inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setTab("product")}
          className={`min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === "product" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          By Product ({analytics.byProduct.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("manufacturer")}
          className={`min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === "manufacturer" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          By Manufacturer ({analytics.byManufacturer.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("case")}
          className={`min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === "case" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          By Case Type ({analytics.byCaseType.length})
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          {tab === "product" && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">#</th>
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Product Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Manufacturer</th>
                  <th className="py-3 px-4 whitespace-nowrap">Division</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Invoices</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Units Sold</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Revenue (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.byProduct.map((p, idx) => (
                  <tr key={p.productId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{p.productName}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{p.manufacturerName}</td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{p.divisions.join(", ")}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{p.invoiceCount}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-teal-800 tabular-nums whitespace-nowrap">
                      {p.unitsSold}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(p.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "manufacturer" && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">#</th>
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Manufacturer / Brand</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Invoices</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Units Sold</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Revenue (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Share %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.byManufacturer.map((m, idx) => (
                  <tr key={m.manufacturerId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{m.manufacturerName}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{m.invoiceCount}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-teal-800 tabular-nums whitespace-nowrap">
                      {m.unitsSold}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(m.revenue)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold whitespace-nowrap">
                      {formatPercent(m.sharePercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "case" && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">#</th>
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Case Type</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Cases Count</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Units Sold</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Net Billed (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Collected (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Due (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.byCaseType.map((c, idx) => (
                  <tr key={c.caseTypeId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{c.caseTypeName}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{c.casesCount}</td>
                    <td className="py-2.5 px-4 text-right font-bold text-teal-800 tabular-nums whitespace-nowrap">
                      {c.unitsSold}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(c.billed)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatINR(c.collected)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                      {formatINR(c.due)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

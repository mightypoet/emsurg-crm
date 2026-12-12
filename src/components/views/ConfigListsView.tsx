"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Building,
  Check,
  Edit3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { DIVISIONS, formatINR } from "@/lib/format";
import { ConfigCategory, ConfigItem, DistributorDirectoryEntry } from "@/lib/types";

interface ConfigListsViewProps {
  configItems: ConfigItem[];
  distributorDirectory?: DistributorDirectoryEntry[];
  onRefresh: () => Promise<void>;
}

const CATEGORIES: { key: ConfigCategory; label: string; hint: string }[] = [
  { key: "institute", label: "Institutes / Hospitals", hint: "Standardized hospital & distributor names" },
  { key: "doctor", label: "Doctors", hint: "Surgeons & consulting specialists" },
  { key: "product", label: "Products", hint: "Implants, anchors, kits & consumables" },
  { key: "manufacturer", label: "Manufacturers", hint: "Smith & Nephew, Osteocare, Local, MJ Surgical..." },
  { key: "case_type", label: "Case Types", hint: "ACL, Meniscus, Shoulder, REGENETEN, ANKLE..." },
  { key: "sales_rep", label: "Sales Reps", hint: "Field executives & sales personnel" },
];

type DirectoryFormState = {
  id?: string;
  party_name: string;
  party_type: string;
  division: string;
  zone: string;
  region: string;
  poc_name: string;
  poc_phone: string;
  credit_days: string;
  opening_balance_apr26: string;
};

const EMPTY_DIR_FORM: DirectoryFormState = {
  party_name: "",
  party_type: "Distributor",
  division: "",
  zone: "",
  region: "",
  poc_name: "",
  poc_phone: "",
  credit_days: "30",
  opening_balance_apr26: "0",
};

function normHeader(val: unknown): string {
  return String(val ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseNum(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "").replace(/[₹,\s]/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function ConfigListsView({
  configItems,
  distributorDirectory = [],
  onRefresh,
}: ConfigListsViewProps) {
  const [section, setSection] = useState<"config" | "directory">("config");
  const [activeCategory, setActiveCategory] = useState<ConfigCategory>("institute");
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);
  const [retagging, setRetagging] = useState(false);
  const [cleaningDoctors, setCleaningDoctors] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Distributor Directory states
  const [dirSearch, setDirSearch] = useState("");
  const [dirForm, setDirForm] = useState<DirectoryFormState>(EMPTY_DIR_FORM);
  const [dirSaving, setDirSaving] = useState(false);
  const [dirImporting, setDirImporting] = useState(false);
  const dirFileInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of configItems) {
      map[c.category] = (map[c.category] ?? 0) + 1;
    }
    return map;
  }, [configItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return configItems.filter((c) => {
      if (c.category !== activeCategory) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [configItems, activeCategory, search]);

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return distributorDirectory.filter((d) => {
      if (!q) return true;
      return (
        d.party_name.toLowerCase().includes(q) ||
        (d.division || "").toLowerCase().includes(q) ||
        (d.zone || "").toLowerCase().includes(q) ||
        (d.region || "").toLowerCase().includes(q) ||
        (d.poc_name || "").toLowerCase().includes(q)
      );
    });
  }, [distributorDirectory, dirSearch]);

  const handleRetagDivisions = async () => {
    setRetagging(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/retag-divisions", {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to re-tag divisions");
      setMessage({
        type: "ok",
        text: `Division Auto-Reclassification complete: scanned ${data.scannedCount} invoices, updated ${data.updatedCount} invoices (Dialysis / MDL / Arthroscopy / Bonesurg / NPWT).`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to re-tag divisions",
      });
    } finally {
      setRetagging(false);
    }
  };

  const handleCleanNonSurgicalDoctors = async () => {
    setCleaningDoctors(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/clean-non-surgical-doctors", {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to clean Dialysis/MDL doctor tags");
      setMessage({
        type: "ok",
        text: `Cleanup complete: scanned ${data.scannedCount} invoices, cleared forward-filled Doctor/Case on ${data.updatedCount} non-surgical invoices (Dialysis: ${data.byDivision?.Dialysis ?? 0}, MDL: ${data.byDivision?.MDL ?? 0}).`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to clean Dialysis/MDL doctor tags",
      });
    } finally {
      setCleaningDoctors(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: activeCategory, name: newName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add item");
      setNewName("");
      setMessage({ type: "ok", text: `Added "${data.item.name}" to Master Config Lists.` });
      await onRefresh();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Failed to add" });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/config/${id}`, {
        method: "PATCH",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update");
      setEditingId(null);
      setMessage({ type: "ok", text: `Updated to "${data.item.name}".` });
      await onRefresh();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Failed to update" });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (item: ConfigItem) => {
    setBusy(true);
    try {
      await fetch(`/api/config/${item.id}`, {
        method: "PATCH",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: item.is_active === 1 ? 0 : 1 }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: ConfigItem) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/config/${item.id}`, { method: "DELETE", cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      if (data.deactivated) {
        setMessage({
          type: "ok",
          text: `"${item.name}" is used on existing invoices, so it was archived instead of deleted.`,
        });
      } else {
        setMessage({ type: "ok", text: `Deleted "${item.name}".` });
      }
      await onRefresh();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Delete failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDirectoryEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirForm.party_name.trim()) return;
    setDirSaving(true);
    setMessage(null);
    try {
      const payload = {
        party_name: dirForm.party_name.trim(),
        party_type: dirForm.party_type.trim() || "Distributor",
        division: dirForm.division.trim() || null,
        zone: dirForm.zone.trim() || null,
        region: dirForm.region.trim() || null,
        poc_name: dirForm.poc_name.trim() || null,
        poc_phone: dirForm.poc_phone.trim() || null,
        credit_days: Math.max(0, Math.round(Number(dirForm.credit_days || 30))),
        opening_balance_apr26: Number(dirForm.opening_balance_apr26 || 0),
      };

      const url = dirForm.id ? `/api/directory/${dirForm.id}` : "/api/directory";
      const method = dirForm.id ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dirForm.id ? payload : { entries: [payload] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save directory entry");
      setDirForm(EMPTY_DIR_FORM);
      setMessage({
        type: "ok",
        text: dirForm.id
          ? `Updated "${payload.party_name}" in Distributor Directory.`
          : `Saved "${payload.party_name}" to Distributor Directory.`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save directory entry",
      });
    } finally {
      setDirSaving(false);
    }
  };

  const handleDeleteDirectoryEntry = async (entry: DistributorDirectoryEntry) => {
    if (!confirm(`Remove "${entry.party_name}" from Distributor Directory?`)) return;
    setMessage(null);
    try {
      const res = await fetch(`/api/directory/${entry.id}`, {
        method: "DELETE",
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      if (dirForm.id === entry.id) setDirForm(EMPTY_DIR_FORM);
      setMessage({ type: "ok", text: `Removed "${entry.party_name}" from Distributor Directory.` });
      await onRefresh();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Delete failed" });
    }
  };

  const handleImportDirectoryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDirImporting(true);
    setMessage(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const targetSheetName =
        wb.SheetNames.find((n) => n.toLowerCase().includes("directory")) || wb.SheetNames[0];
      const ws = wb.Sheets[targetSheetName];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });

      let headerRowIdx = -1;
      let colMap: Record<string, number> = {};

      for (let r = 0; r < Math.min(12, aoa.length); r++) {
        const row = aoa[r] ?? [];
        const tempMap: Record<string, number> = {};
        for (let c = 0; c < row.length; c++) {
          const h = normHeader(row[c]);
          if (!h) continue;
          if (h.includes("party name") || h.includes("distributor") || h === "name" || h === "party" || h.includes("institute")) {
            if (tempMap.party_name === undefined) tempMap.party_name = c;
          } else if (h === "type" || h.includes("party type") || h.includes("category")) {
            if (tempMap.party_type === undefined) tempMap.party_type = c;
          } else if (h.includes("division") || h === "div") {
            if (tempMap.division === undefined) tempMap.division = c;
          } else if (h.includes("zone")) {
            if (tempMap.zone === undefined) tempMap.zone = c;
          } else if (h.includes("region") || h.includes("state") || h.includes("city") || h.includes("location")) {
            if (tempMap.region === undefined) tempMap.region = c;
          } else if (h.includes("poc phone") || h.includes("phone") || h.includes("mobile") || h.includes("contact no")) {
            if (tempMap.poc_phone === undefined) tempMap.poc_phone = c;
          } else if (h.includes("poc") || h.includes("contact person")) {
            if (tempMap.poc_name === undefined) tempMap.poc_name = c;
          } else if (h.includes("credit days") || h.includes("credit term") || h === "days") {
            if (tempMap.credit_days === undefined) tempMap.credit_days = c;
          } else if (h.includes("opening")) {
            if (tempMap.opening_balance_apr26 === undefined) tempMap.opening_balance_apr26 = c;
          }
        }
        if (tempMap.party_name !== undefined && Object.keys(tempMap).length >= 2) {
          headerRowIdx = r;
          colMap = tempMap;
          break;
        }
      }

      if (headerRowIdx < 0) {
        throw new Error(
          `Could not locate Party Name header row in sheet "${targetSheetName}". Expected columns like Party Name, Type, Division, Zone, POC Name, Opening Balance.`
        );
      }

      const parsedEntries = [];
      for (let r = headerRowIdx + 1; r < aoa.length; r++) {
        const row = aoa[r] ?? [];
        const partyName = String(row[colMap.party_name] ?? "").trim();
        if (!partyName || partyName.toLowerCase() === "total" || partyName.toLowerCase() === "grand total") {
          continue;
        }
        parsedEntries.push({
          party_name: partyName,
          party_type:
            colMap.party_type !== undefined
              ? String(row[colMap.party_type] ?? "").trim() || "Distributor"
              : "Distributor",
          division:
            colMap.division !== undefined ? String(row[colMap.division] ?? "").trim() || null : null,
          zone: colMap.zone !== undefined ? String(row[colMap.zone] ?? "").trim() || null : null,
          region: colMap.region !== undefined ? String(row[colMap.region] ?? "").trim() || null : null,
          poc_name:
            colMap.poc_name !== undefined ? String(row[colMap.poc_name] ?? "").trim() || null : null,
          poc_phone:
            colMap.poc_phone !== undefined ? String(row[colMap.poc_phone] ?? "").trim() || null : null,
          credit_days:
            colMap.credit_days !== undefined
              ? Math.max(0, Math.round(parseNum(row[colMap.credit_days]) || 30))
              : 30,
          opening_balance_apr26:
            colMap.opening_balance_apr26 !== undefined
              ? parseNum(row[colMap.opening_balance_apr26])
              : 0,
        });
      }

      if (parsedEntries.length === 0) {
        throw new Error(`No party rows found below header row in "${targetSheetName}".`);
      }

      const res = await fetch("/api/directory", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: parsedEntries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Directory import failed");

      setMessage({
        type: "ok",
        text: `Imported ${data.upsertedCount ?? parsedEntries.length} parties from "${targetSheetName}" into Distributor Directory.`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to import Distributor Directory file",
      });
    } finally {
      setDirImporting(false);
      if (dirFileInputRef.current) dirFileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Settings2 className="w-6 h-6 text-teal-600" />
            Master Config Lists & Distributor Directory
          </h1>
          <p className="text-sm text-slate-500">
            Centralized master lists, division auto-classification rules, and Distributor Directory opening balances
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={retagging}
            onClick={handleRetagDivisions}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-violet-300 bg-violet-50 hover:bg-violet-100 text-xs font-bold text-violet-900 cursor-pointer disabled:opacity-60 shadow-2xs w-full sm:w-auto"
          >
            <RefreshCw className={`w-4 h-4 ${retagging ? "animate-spin" : ""}`} />
            {retagging ? "Re-Tagging Divisions..." : "Re-Tag Divisions on Existing Invoices"}
          </button>

          <button
            type="button"
            disabled={cleaningDoctors}
            onClick={handleCleanNonSurgicalDoctors}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-900 cursor-pointer disabled:opacity-60 shadow-2xs w-full sm:w-auto"
          >
            <RefreshCw className={`w-4 h-4 ${cleaningDoctors ? "animate-spin" : ""}`} />
            {cleaningDoctors ? "Cleaning Dialysis/MDL..." : "Clean Non-Surgical Doctors"}
          </button>
        </div>
      </div>

      {/* Top Section Switcher */}
      <div className="flex flex-col sm:inline-flex sm:flex-row bg-white border border-slate-200 rounded-xl p-1 shadow-2xs gap-1 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => {
            setSection("config");
            setMessage(null);
          }}
          className={`min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
            section === "config"
              ? "bg-slate-900 text-white shadow-2xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Settings2 className="w-3.5 h-3.5" />
          Master Config Lists ({configItems.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSection("directory");
            setMessage(null);
          }}
          className={`min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
            section === "directory"
              ? "bg-teal-600 text-white shadow-2xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Building className="w-3.5 h-3.5" />
          Distributor Directory ({distributorDirectory.length})
        </button>
      </div>

      {message && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {section === "config" ? (
        <>
          {/* Category Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.key);
                    setEditingId(null);
                    setMessage(null);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold truncate">{cat.label}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? "text-teal-300" : "text-slate-400"}`}>
                    {counts[cat.key] ?? 0} entries
                  </div>
                </button>
              );
            })}
          </div>

          {/* Add Form + Search */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={`Add new ${CATEGORIES.find((c) => c.key === activeCategory)?.label.slice(0, -1)} (case-insensitive duplicate check)...`}
                required
                className="flex-1 min-h-[44px] sm:min-h-0 h-10 px-3 rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:border-teal-600"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Standardized Entry
              </button>
            </form>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter current list..."
                className="w-full min-h-[44px] sm:min-h-0 h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-sm sm:text-xs focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Items Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Standardized Name</th>
                    <th className="py-3 px-4 whitespace-nowrap">Details / Metadata</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => {
                    let metaText = "—";
                    if (item.meta) {
                      try {
                        const obj = JSON.parse(item.meta);
                        metaText = Object.values(obj).filter(Boolean).join(" • ") || "—";
                      } catch {
                        metaText = item.meta;
                      }
                    }
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                          {editingId === item.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="h-8 px-2.5 rounded border border-teal-600 text-xs font-semibold"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(item.id)}
                                className="p-1.5 rounded bg-teal-600 text-white cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="p-1.5 rounded bg-slate-200 text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            item.name
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{metaText}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                              item.is_active === 1
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {item.is_active === 1 ? "Active" : "Archived"}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditName(item.name);
                              }}
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {/* Distributor Directory Form + Bulk Sheet Importer */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {dirForm.id ? `Editing: ${dirForm.party_name}` : "Add / Update Distributor or Party"}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Populates header metadata (POC, Zone, Credit Terms) and Opening Balance (01 Apr 2026) in Unified Party Ledgers
                </p>
              </div>
              <div>
                <input
                  ref={dirFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportDirectoryFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={dirImporting}
                  onClick={() => dirFileInputRef.current?.click()}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-900 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 w-full sm:w-auto"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {dirImporting ? "Importing Sheet..." : "Import Directory Excel / CSV"}
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveDirectoryEntry} className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Party / Distributor Name *
                </label>
                <input
                  type="text"
                  required
                  value={dirForm.party_name}
                  onChange={(e) => setDirForm((p) => ({ ...p, party_name: e.target.value }))}
                  placeholder="e.g. Helios Medical Systems"
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Party Type</label>
                <select
                  value={dirForm.party_type}
                  onChange={(e) => setDirForm((p) => ({ ...p, party_type: e.target.value }))}
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                >
                  <option value="Distributor">Distributor</option>
                  <option value="Institute">Institute / Hospital</option>
                  <option value="Sub-Dealer">Sub-Dealer</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Division</label>
                <select
                  value={dirForm.division}
                  onChange={(e) => setDirForm((p) => ({ ...p, division: e.target.value }))}
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                >
                  <option value="">— Multi / General —</option>
                  {DIVISIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Zone</label>
                <input
                  type="text"
                  value={dirForm.zone}
                  onChange={(e) => setDirForm((p) => ({ ...p, zone: e.target.value }))}
                  placeholder="e.g. East Zone"
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Region / City</label>
                <input
                  type="text"
                  value={dirForm.region}
                  onChange={(e) => setDirForm((p) => ({ ...p, region: e.target.value }))}
                  placeholder="e.g. Kolkata / West Bengal"
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">POC Name</label>
                <input
                  type="text"
                  value={dirForm.poc_name}
                  onChange={(e) => setDirForm((p) => ({ ...p, poc_name: e.target.value }))}
                  placeholder="Contact person"
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">POC Phone</label>
                <input
                  type="text"
                  value={dirForm.poc_phone}
                  onChange={(e) => setDirForm((p) => ({ ...p, poc_phone: e.target.value }))}
                  placeholder="Mobile / Landline"
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Credit Days</label>
                <input
                  type="number"
                  min="0"
                  value={dirForm.credit_days}
                  onChange={(e) => setDirForm((p) => ({ ...p, credit_days: e.target.value }))}
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-base sm:text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Opening Bal Apr 26 (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={dirForm.opening_balance_apr26}
                  onChange={(e) =>
                    setDirForm((p) => ({ ...p, opening_balance_apr26: e.target.value }))
                  }
                  className="w-full min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-base sm:text-xs"
                />
              </div>

              <div className="sm:col-span-3 lg:col-span-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
                {dirForm.id && (
                  <button
                    type="button"
                    onClick={() => setDirForm(EMPTY_DIR_FORM)}
                    className="min-h-[44px] sm:min-h-0 h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={dirSaving}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  {dirSaving ? "Saving..." : dirForm.id ? "Update Directory Party" : "Save Directory Party"}
                </button>
              </div>
            </form>
          </div>

          {/* Search & Table */}
          <div className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search Distributor Directory by name, division, zone, region or POC..."
                className="w-full min-h-[44px] sm:min-h-0 h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-sm sm:text-xs focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="w-full overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Party Name</th>
                    <th className="py-3 px-4 whitespace-nowrap">Type</th>
                    <th className="py-3 px-4 whitespace-nowrap">Division</th>
                    <th className="py-3 px-4 whitespace-nowrap">Zone / Region</th>
                    <th className="py-3 px-4 whitespace-nowrap">POC</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Credit Days</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Opening Bal (₹)</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDirectory.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        No entries in Distributor Directory yet. Add parties above or import your Distributor Directory sheet.
                      </td>
                    </tr>
                  ) : (
                    filteredDirectory.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">{entry.party_name}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[11px]">
                            {entry.party_type}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                          {entry.division || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {entry.zone || "—"}
                          {entry.region ? ` • ${entry.region}` : ""}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          <div>{entry.poc_name || "—"}</div>
                          {entry.poc_phone && (
                            <div className="text-[11px] text-slate-400">{entry.poc_phone}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums whitespace-nowrap">{entry.credit_days}d</td>
                        <td className="py-2.5 px-4 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                          {formatINR(entry.opening_balance_apr26)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setDirForm({
                                  id: entry.id,
                                  party_name: entry.party_name,
                                  party_type: entry.party_type || "Distributor",
                                  division: entry.division || "",
                                  zone: entry.zone || "",
                                  region: entry.region || "",
                                  poc_name: entry.poc_name || "",
                                  poc_phone: entry.poc_phone || "",
                                  credit_days: String(entry.credit_days ?? 30),
                                  opening_balance_apr26: String(entry.opening_balance_apr26 ?? 0),
                                })
                              }
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDirectoryEntry(entry)}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import { Check, Edit3, Plus, Search, Settings2, Trash2, X } from "lucide-react";
import { ConfigCategory, ConfigItem } from "@/lib/types";

interface ConfigListsViewProps {
  configItems: ConfigItem[];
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

export function ConfigListsView({ configItems, onRefresh }: ConfigListsViewProps) {
  const [activeCategory, setActiveCategory] = useState<ConfigCategory>("institute");
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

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

  const metaPlaceholder =
    activeCategory === "institute"
      ? "City / Branch (optional)"
      : activeCategory === "doctor"
      ? "Specialty (optional)"
      : activeCategory === "product"
      ? "Default Manufacturer (optional)"
      : "Notes (optional)";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Settings2 className="w-6 h-6 text-teal-600" />
          Master Config Lists (Config_Lists)
        </h1>
        <p className="text-sm text-slate-500">
          Centralized master lists enforce zero spelling/case duplicates across all invoice dropdowns and analytics
        </p>
      </div>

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

      {/* Add Form + Search */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={`Add new ${CATEGORIES.find((c) => c.key === activeCategory)?.label.slice(0, -1)} (case-insensitive duplicate check)...`}
            required
            className="flex-1 h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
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
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-teal-600"
          />
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
              <th className="py-3 px-4">Standardized Name</th>
              <th className="py-3 px-4">Details / Metadata</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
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
                  <td className="py-2.5 px-4 font-semibold text-slate-900">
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
                  <td className="py-2.5 px-4 text-slate-500">{metaText}</td>
                  <td className="py-2.5 px-4">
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
                  <td className="py-2.5 px-4 text-right">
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
  );
}

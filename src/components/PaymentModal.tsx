"use client";

import React, { useEffect, useState } from "react";
import { X, IndianRupee, CheckCircle2 } from "lucide-react";
import { formatDateIN, formatINR, PAYMENT_MODES } from "@/lib/format";
import { InvoiceRecord, PaymentMode } from "@/lib/types";

interface PaymentModalProps {
  invoice: InvoiceRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export function PaymentModal({ invoice, onClose, onSaved }: PaymentModalProps) {
  const [amount, setAmount] = useState(0);
  const [crAdjustment, setCrAdjustment] = useState(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("NEFT");
  const [paymentDate, setPaymentDate] = useState("2026-12-10");
  const [referenceNo, setReferenceNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setAmount(invoice.pending_due);
    setCrAdjustment(0);
    setPaymentMode(invoice.payment_mode === "Credit" ? "NEFT" : invoice.payment_mode);
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReferenceNo("");
    setRemarks("");
    setError(null);
  }, [invoice]);

  if (!invoice) return null;

  const remainingAfter = Math.max(0, invoice.pending_due - Number(amount || 0) - Number(crAdjustment || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payment`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(amount || 0),
          cr_note_adjustment: Number(crAdjustment || 0),
          payment_mode: paymentMode,
          payment_date: paymentDate,
          reference_no: referenceNo.trim() || null,
          remarks: remarks.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log payment");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log payment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">Update Payment — {invoice.invoice_no}</h3>
            <p className="text-xs text-slate-300">
              {invoice.institute_name} • {invoice.doctor_name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-slate-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
            <div>
              <div className="text-[11px] text-slate-500">Net Total</div>
              <div className="text-sm font-bold text-slate-900 tabular-nums">{formatINR(invoice.net_total)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Already Paid</div>
              <div className="text-sm font-bold text-emerald-700 tabular-nums">{formatINR(invoice.paid_amount)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Current Due</div>
              <div className="text-sm font-bold text-rose-700 tabular-nums">{formatINR(invoice.pending_due)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Received (₹)
              </label>
              <input
                type="number"
                min={0}
                max={invoice.pending_due}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-semibold tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Extra Cr Note Adj (₹)
              </label>
              <input
                type="number"
                min={0}
                value={crAdjustment}
                onChange={(e) => setCrAdjustment(Math.max(0, Number(e.target.value)))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-semibold tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full h-10 px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium focus:outline-none focus:border-teal-600"
              >
                {PAYMENT_MODES.filter((m) => m !== "Credit").map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">UTR / Cheque No</label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Optional reference..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Part payment"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-teal-50 border border-teal-200 text-xs">
            <span className="font-medium text-teal-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" /> Balance Pending After Update:
            </span>
            <span className="font-bold text-teal-900 tabular-nums">{formatINR(remainingAfter)}</span>
          </div>

          {invoice.payments && invoice.payments.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Previous Payments ({invoice.payments.length})
              </div>
              <div className="max-h-24 overflow-y-auto space-y-1">
                {invoice.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-2.5 py-1 rounded">
                    <span>
                      {formatDateIN(p.payment_date)} • {p.payment_mode}
                      {p.notes ? ` (${p.notes})` : ""}
                    </span>
                    <span className="font-semibold text-emerald-700 tabular-nums">{formatINR(p.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              {saving ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

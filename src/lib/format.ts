export const FY_MONTHS = [
  { monthKey: "2026-04", financialMonth: "April 2026", shortLabel: "Apr 26" },
  { monthKey: "2026-05", financialMonth: "May 2026", shortLabel: "May 26" },
  { monthKey: "2026-06", financialMonth: "June 2026", shortLabel: "Jun 26" },
  { monthKey: "2026-07", financialMonth: "July 2026", shortLabel: "Jul 26" },
  { monthKey: "2026-08", financialMonth: "August 2026", shortLabel: "Aug 26" },
  { monthKey: "2026-09", financialMonth: "September 2026", shortLabel: "Sep 26" },
  { monthKey: "2026-10", financialMonth: "October 2026", shortLabel: "Oct 26" },
  { monthKey: "2026-11", financialMonth: "November 2026", shortLabel: "Nov 26" },
  { monthKey: "2026-12", financialMonth: "December 2026", shortLabel: "Dec 26" },
  { monthKey: "2027-01", financialMonth: "January 2027", shortLabel: "Jan 27" },
  { monthKey: "2027-02", financialMonth: "February 2027", shortLabel: "Feb 27" },
  { monthKey: "2027-03", financialMonth: "March 2027", shortLabel: "Mar 27" },
] as const;

export const DIVISIONS = [
  "Arthroscopy",
  "Bonesurg",
  "NPWT",
  "Dialysis",
  "MDL",
  "Spine",
  "Others",
] as const;
export const PAYMENT_MODES = ["NEFT", "Cheque", "Cash", "UPI", "Credit"] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatINR(amount: number | null | undefined, compact = false): string {
  const val = Number(amount ?? 0);
  if (!Number.isFinite(val)) return "₹0";
  if (compact) {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
    if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)} K`;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

export function formatINRExact(amount: number | null | undefined): string {
  const val = Number(amount ?? 0);
  if (!Number.isFinite(val)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "0.0%";
  return `${value.toFixed(1)}%`;
}

export function deriveFinancialMonth(isoDate: string): {
  financialMonth: string;
  monthKey: string;
} {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) {
    return { financialMonth: "April 2026", monthKey: "2026-04" };
  }
  const [yStr, mStr] = isoDate.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES[monthIdx] ?? "April";
  return {
    financialMonth: `${monthName} ${year}`,
    monthKey: `${yStr}-${mStr}`,
  };
}

export function formatDateIN(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function daysBetween(fromIso: string, toIso = new Date().toISOString().slice(0, 10)): number {
  const a = new Date(fromIso);
  const b = new Date(toIso);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24)));
}

export function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const lines = [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

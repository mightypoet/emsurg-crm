import {
  buildUnifiedPartyLedger,
  computeDoctorAnalytics,
  computeExecutiveSummary,
  computeInstituteAnalytics,
  computeProductAnalytics,
  computeUnifiedPartySummaries,
} from "./analytics";
import { daysBetween, DIVISIONS, formatINR, formatPercent, FY_MONTHS } from "./format";
import { deduplicateLatestTallyLedgers, formatShortZoneName } from "./tallyExtractor";
import {
  ConfigItem,
  DistributorDirectoryEntry,
  DivisionName,
  InvoiceRecord,
  PartyLedgerEntryRecord,
  TallyDebtorLedger,
} from "./types";

export type AiChartType = "pie" | "donut" | "bar" | "stacked_bar" | "line";

export interface AiKpiCard {
  label: string;
  value: string;
  subtext?: string;
  tone?: "default" | "teal" | "emerald" | "rose" | "amber";
}

export interface AiChartSpec {
  type: AiChartType;
  title: string;
  xKey: string;
  series: { key: string; label: string; color: string }[];
  data: Record<string, string | number>[];
  valueFormat?: "inr" | "number" | "percent";
}

export interface AiTableColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  format?: "text" | "inr" | "number" | "percent";
}

export interface AiTableSpec {
  columns: AiTableColumn[];
  rows: Record<string, string | number>[];
  totalsRow?: Record<string, string | number>;
}

export interface AiAnalyticsResponse {
  answer: string;
  kpis?: AiKpiCard[];
  chart?: AiChartSpec;
  table?: AiTableSpec;
  followUps: string[];
  engine: "gemini" | "deterministic";
}

export type AnalyticsGroupBy =
  | "division"
  | "month"
  | "institute"
  | "doctor"
  | "case_type"
  | "product"
  | "manufacturer"
  | "sales_rep"
  | "payment_mode"
  | "ageing"
  | "tally_zone"
  | "tally_party"
  | "tally_reconciliation"
  | "unified_ledger";

export type AnalyticsMetric =
  | "revenue"
  | "collection"
  | "pending_due"
  | "units"
  | "cases"
  | "efficiency"
  | "doctor_payout";

export interface AnalyticsIntent {
  groupBy: AnalyticsGroupBy;
  metric: AnalyticsMetric;
  chartType: AiChartType;
  division?: DivisionName | "ALL";
  fromMonth?: string;
  toMonth?: string;
  caseTypes?: string[];
  institutes?: string[];
  doctors?: string[];
  manufacturers?: string[];
  products?: string[];
  onlyDue?: boolean;
  limit?: number;
  followUps?: string[];
}

const CHART_PALETTE = [
  "#0f766e", // teal-700
  "#0284c7", // sky-600
  "#f59e0b", // amber-500
  "#6366f1", // indigo-500
  "#e11d48", // rose-600
  "#10b981", // emerald-500
  "#8b5cf6", // violet-500
  "#f97316", // orange-500
];

const MONTH_NAME_MAP: Record<string, string> = {
  april: "2026-04",
  apr: "2026-04",
  may: "2026-05",
  june: "2026-06",
  jun: "2026-06",
  july: "2026-07",
  jul: "2026-07",
  august: "2026-08",
  aug: "2026-08",
  september: "2026-09",
  sep: "2026-09",
  sept: "2026-09",
  october: "2026-10",
  oct: "2026-10",
  november: "2026-11",
  nov: "2026-11",
  december: "2026-12",
  dec: "2026-12",
  january: "2027-01",
  jan: "2027-01",
  february: "2027-02",
  feb: "2027-02",
  march: "2027-03",
  mar: "2027-03",
};

function extractMonthRange(qLower: string): { fromMonth?: string; toMonth?: string } {
  const rangeMatch = qLower.match(
    /(?:from|between)?\s*\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b(?:\s*202[67])?\s*(?:to|through|until|and|-|–)\s*\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b/i
  );
  if (rangeMatch) {
    const m1 = MONTH_NAME_MAP[rangeMatch[1].toLowerCase()];
    const m2 = MONTH_NAME_MAP[rangeMatch[2].toLowerCase()];
    if (m1 && m2) {
      return m1 <= m2 ? { fromMonth: m1, toMonth: m2 } : { fromMonth: m2, toMonth: m1 };
    }
  }

  for (const [token, mk] of Object.entries(MONTH_NAME_MAP)) {
    const re = new RegExp(`\\b${token}\\b`, "i");
    if (re.test(qLower)) {
      return { fromMonth: mk, toMonth: mk };
    }
  }

  if (qLower.includes("q1")) return { fromMonth: "2026-04", toMonth: "2026-06" };
  if (qLower.includes("q2")) return { fromMonth: "2026-07", toMonth: "2026-09" };
  if (qLower.includes("q3")) return { fromMonth: "2026-10", toMonth: "2026-12" };
  if (qLower.includes("q4")) return { fromMonth: "2027-01", toMonth: "2027-03" };

  return {};
}

export function parseQuestionDeterministically(
  question: string,
  invoices: InvoiceRecord[],
  configItems: ConfigItem[]
): AnalyticsIntent {
  const q = question.toLowerCase();

  // Detect division filter
  let division: DivisionName | "ALL" = "ALL";
  if (/\barthro/i.test(q)) division = "Arthroscopy";
  else if (/\bbone/i.test(q) || /\btrauma\b/i.test(q)) division = "Bonesurg";
  else if (/\bnpwt\b/i.test(q) || /\bwound\b/i.test(q) || /\bcell\s*surg\b/i.test(q)) division = "NPWT";
  else if (/\bspine\b|\btecres\b|\bteknimed\b|\bkypho\b|\bcure\s*surgical/i.test(q)) division = "Spine";
  else if (/\bothers?\b|\bmedbone\b|\bextra\b/i.test(q)) division = "Others";
  else if (
    (/\bdialysis\b|\bbicarb|\bcitrate|\bhemodialysis\b/i.test(q)) &&
    !/\btally\b|\bdebtors dialysis\b|\bzone/i.test(q)
  ) {
    division = "Dialysis";
  } else if (/\bmdl\b/i.test(q)) {
    division = "MDL";
  }

  // Detect month range
  const { fromMonth, toMonth } = extractMonthRange(q);

  // Detect matched case types, institutes, doctors, manufacturers
  const uniqueCaseTypes = Array.from(
    new Set([
      ...configItems.filter((c) => c.category === "case_type").map((c) => c.name),
      ...invoices.map((i) => i.case_type_name),
    ])
  );
  const matchedCaseTypes = uniqueCaseTypes.filter((ct) => {
    const escaped = ct.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(q);
  });

  const uniqueInstitutes = Array.from(new Set(invoices.map((i) => i.institute_name)));
  const matchedInstitutes = uniqueInstitutes.filter((inst) => {
    const lower = inst.toLowerCase();
    const firstWord = lower.split(" ")[0];
    return q.includes(lower) || (firstWord.length >= 4 && new RegExp(`\\b${firstWord}\\b`, "i").test(q));
  });

  const uniqueDoctors = Array.from(new Set(invoices.map((i) => i.doctor_name)));
  const matchedDoctors = uniqueDoctors.filter((doc) => {
    const lower = doc.toLowerCase();
    const lastToken = lower.replace(/^dr\.?\s*/i, "").trim();
    return q.includes(lower) || (lastToken.length >= 3 && new RegExp(`\\b${lastToken}\\b`, "i").test(q));
  });

  const uniqueMfrs = Array.from(
    new Set(invoices.flatMap((i) => i.items.map((it) => it.manufacturer)))
  );
  const matchedMfrs = uniqueMfrs.filter((m) => q.includes(m.toLowerCase()));

  // Detect limit (e.g., Top 5, Top 10, Top 20)
  const limitMatch = q.match(/\btop\s+(\d+)\b/i);
  const limit = limitMatch ? Math.min(50, Math.max(1, Number(limitMatch[1]))) : undefined;

  // Detect explicit chart type requested
  let explicitChart: AiChartType | undefined;
  if (/\bdonut\b/i.test(q)) explicitChart = "donut";
  else if (/\bpie\b/i.test(q)) explicitChart = "pie";
  else if (/\bstacked\b/i.test(q)) explicitChart = "stacked_bar";
  else if (/\bline\b|\btrend\b/i.test(q)) explicitChart = "line";
  else if (/\bbar\b|\bgraph\b|\bchart\b/i.test(q)) explicitChart = "bar";

  // Detect metric
  let metric: AnalyticsMetric = "revenue";
  if (/\bpayout|\bcommission|\bdoctor fee/i.test(q)) metric = "doctor_payout";
  else if (/\bdue\b|\bdues\b|\boutstanding\b|\bpending\b|\bdebtor/i.test(q)) metric = "pending_due";
  else if (/\befficiency\b/i.test(q)) metric = "efficiency";
  else if (/\bcollect/i.test(q) || /\bpaid\b/i.test(q) || /\breceipt/i.test(q)) metric = "collection";
  else if (/\bunit|\bqty|\bquantit/i.test(q)) metric = "units";
  else if (/\bcase|\bcount|\bhow many\b/i.test(q)) metric = "cases";

  // Detect groupBy
  let groupBy: AnalyticsGroupBy = "month";
  if (/\bmismatch|\bvariance|\breconcil|\bdifference\b|\bdiscrepanc/i.test(q)) {
    groupBy = "tally_reconciliation";
  } else if (
    (/\bunified\b|\bdistributor book|\bparty ledger|\bstatement\b|\bopening balance/i.test(q) ||
      (/\bdistributor/i.test(q) && /\bledger|\bbalance|\breceipt|\butr/i.test(q))) &&
    !/\btally\b/i.test(q)
  ) {
    groupBy = "unified_ledger";
  } else if (/\btally\b|\bzone\b|\bdebtors dialysis\b|\bclosing due|\bclosing balance/i.test(q)) {
    groupBy = /\bparty|\bparties|\bdebtor|\btop\s+\d+/i.test(q) && !/\bzone/i.test(q) ? "tally_party" : "tally_zone";
  } else if (metric === "doctor_payout") {
    groupBy = /\bmonth/i.test(q) ? "month" : "doctor";
  } else if (/\bdivision/i.test(q)) {
    groupBy = "division";
  } else if (/\bageing|\baging|\boverdue|\b90\+|90 days/i.test(q)) {
    groupBy = "ageing";
  } else if (/\bdoctor|\bsurgeon|\bdr\b/i.test(q) || matchedDoctors.length > 0) {
    groupBy = matchedDoctors.length > 0 && /\bmonth/i.test(q) ? "month" : "doctor";
  } else if (/\binstitute|\bhospital|\bdistributor|\bparty|\bparties|\bclient/i.test(q) || matchedInstitutes.length > 0) {
    groupBy = matchedInstitutes.length > 0 && /\bmonth/i.test(q) ? "month" : "institute";
  } else if (/\bproduct|\bimplant|\bsku|\bkit|\banchor|\bpowder\b/i.test(q)) {
    groupBy = "product";
  } else if (/\bmanufacturer|\bbrand|\bsmith\b|\bosteocare\b|\bmj surgical\b/i.test(q)) {
    groupBy = "manufacturer";
  } else if (/\bsales rep|\bperson|\brep\b|\bexecutive|\bteam/i.test(q)) {
    groupBy = "sales_rep";
  } else if (/\bpayment mode|\bmode\b|\bneft\b|\bcheque\b|\bupi\b|\bcash\b/i.test(q)) {
    groupBy = "payment_mode";
  } else if (/\bcase type|\bprocedure/i.test(q) || (matchedCaseTypes.length > 0 && !/\bdoctor/i.test(q))) {
    groupBy = "case_type";
  } else if (/\bmonth|\bbilled vs collected|\bmonthly/i.test(q) || fromMonth || toMonth) {
    groupBy = "month";
  }

  // Choose sensible default chartType if not explicitly stated
  let chartType: AiChartType = explicitChart ?? "bar";
  if (!explicitChart) {
    if (groupBy === "division" || groupBy === "manufacturer" || groupBy === "payment_mode") {
      chartType = "donut";
    } else if (groupBy === "tally_zone" && metric === "pending_due") {
      chartType = "pie";
    } else if (groupBy === "month" && metric === "efficiency") {
      chartType = "line";
    } else {
      chartType = "bar";
    }
  }

  return {
    groupBy,
    metric,
    chartType,
    division,
    fromMonth,
    toMonth,
    caseTypes: matchedCaseTypes.length > 0 ? matchedCaseTypes : undefined,
    institutes: matchedInstitutes.length > 0 ? matchedInstitutes : undefined,
    doctors: matchedDoctors.length > 0 ? matchedDoctors : undefined,
    manufacturers: matchedMfrs.length > 0 ? matchedMfrs : undefined,
    onlyDue: metric === "pending_due",
    limit,
  };
}

function filterInvoices(invoices: InvoiceRecord[], intent: AnalyticsIntent): InvoiceRecord[] {
  return invoices.filter((inv) => {
    if (intent.division && intent.division !== "ALL" && inv.division !== intent.division) return false;
    if (intent.fromMonth && inv.month_key < intent.fromMonth) return false;
    if (intent.toMonth && inv.month_key > intent.toMonth) return false;
    if (intent.caseTypes && intent.caseTypes.length > 0) {
      const targets = new Set(intent.caseTypes.map((c) => c.toLowerCase()));
      if (!targets.has(inv.case_type_name.toLowerCase())) return false;
    }
    if (intent.institutes && intent.institutes.length > 0) {
      const targets = new Set(intent.institutes.map((x) => x.toLowerCase()));
      if (!targets.has(inv.institute_name.toLowerCase())) return false;
    }
    if (intent.doctors && intent.doctors.length > 0) {
      const targets = new Set(intent.doctors.map((x) => x.toLowerCase()));
      if (!targets.has(inv.doctor_name.toLowerCase())) return false;
    }
    if (intent.manufacturers && intent.manufacturers.length > 0) {
      const targets = new Set(intent.manufacturers.map((x) => x.toLowerCase()));
      if (!inv.items.some((it) => targets.has(it.manufacturer.toLowerCase()))) return false;
    }
    if (intent.onlyDue && inv.pending_due <= 0) return false;
    return true;
  });
}

function describeScope(intent: AnalyticsIntent): string {
  const parts: string[] = [];
  if (intent.division && intent.division !== "ALL") parts.push(intent.division);
  if (intent.caseTypes && intent.caseTypes.length > 0) parts.push(intent.caseTypes.join(" / "));
  if (intent.institutes && intent.institutes.length > 0) parts.push(intent.institutes.join(", "));
  if (intent.doctors && intent.doctors.length > 0) parts.push(intent.doctors.join(", "));
  if (intent.fromMonth || intent.toMonth) {
    const f = FY_MONTHS.find((m) => m.monthKey === (intent.fromMonth || "2026-04"))?.shortLabel ?? intent.fromMonth;
    const t = FY_MONTHS.find((m) => m.monthKey === (intent.toMonth || "2027-03"))?.shortLabel ?? intent.toMonth;
    parts.push(f === t ? `${f}` : `${f} – ${t}`);
  }
  return parts.length > 0 ? ` (${parts.join(" • ")})` : " (FY 2026–27)";
}

function executeTallyAnalyticsIntent(
  allInvoices: InvoiceRecord[],
  rawTallyLedgers: TallyDebtorLedger[],
  intent: AnalyticsIntent,
  engine: "gemini" | "deterministic"
): AiAnalyticsResponse {
  const tallyLedgers = deduplicateLatestTallyLedgers(rawTallyLedgers);
  if (tallyLedgers.length === 0) {
    return {
      answer:
        "No Tally debtor ledger data is currently loaded in the CRM (`tally_debtor_ledgers` is empty). Upload your Tally Group Summary workbook via Upload Raw Sheet & Tally → Lane B first.",
      kpis: [{ label: "Tally Records", value: "0", tone: "amber" }],
      followUps: [
        "Show division-wise revenue split as a pie chart",
        "Top 10 institutes by pending dues",
      ],
      engine,
    };
  }

  let totOpening = 0;
  let totDebit = 0;
  let totCredit = 0;
  let totClosing = 0;
  for (const l of tallyLedgers) {
    totOpening += l.opening_balance;
    totDebit += l.debit_billed;
    totCredit += l.credit_collected;
    totClosing += l.closing_balance;
  }
  const collRatio = totDebit > 0 ? (totCredit / totDebit) * 100 : 0;

  const tallyKpis: AiKpiCard[] = [
    { label: "Tally Opening", value: formatINR(totOpening), subtext: `${tallyLedgers.length} ledgers`, tone: "default" },
    { label: "Tally Billed (Debit)", value: formatINR(totDebit), subtext: "Official period billing", tone: "teal" },
    { label: "Tally Collected (Credit)", value: formatINR(totCredit), subtext: `${formatPercent(collRatio)} of Debit`, tone: "emerald" },
    { label: "Official Closing Due", value: formatINR(totClosing), subtext: tallyLedgers[0]?.period_label, tone: "rose" },
  ];

  if (intent.groupBy === "tally_zone") {
    const zoneMap = new Map<
      string,
      { zone: string; parties: number; opening: number; debit: number; credit: number; closing: number }
    >();
    for (const l of tallyLedgers) {
      const zName = formatShortZoneName(l.zone_group);
      if (!zoneMap.has(zName)) {
        zoneMap.set(zName, { zone: zName, parties: 0, opening: 0, debit: 0, credit: 0, closing: 0 });
      }
      const z = zoneMap.get(zName)!;
      z.parties += 1;
      z.opening += l.opening_balance;
      z.debit += l.debit_billed;
      z.credit += l.credit_collected;
      z.closing += l.closing_balance;
    }
    const zones = Array.from(zoneMap.values()).sort((a, b) =>
      intent.metric === "revenue"
        ? b.debit - a.debit
        : intent.metric === "collection"
        ? b.credit - a.credit
        : b.closing - a.closing
    );
    const topZ = zones[0];
    const focusKey =
      intent.metric === "revenue" ? "debit" : intent.metric === "collection" ? "credit" : "closing";

    return {
      answer: `Official Tally Sundry Debtors across ${zones.length} zones total ${formatINR(totClosing)} in closing dues (${formatINR(totDebit)} billed, ${formatINR(totCredit)} collected). ${
        topZ ? `${topZ.zone} has the highest ${focusKey === "debit" ? "billing" : focusKey === "credit" ? "collection" : "closing due"} at ${formatINR(topZ[focusKey])}.` : ""
      }`,
      kpis: tallyKpis,
      chart: {
        type: intent.chartType,
        title: `Tally Zone-Wise ${focusKey === "debit" ? "Billed (Debit)" : focusKey === "credit" ? "Collected (Credit)" : "Closing Dues"}`,
        xKey: "zone",
        valueFormat: "inr",
        series:
          intent.chartType === "pie" || intent.chartType === "donut"
            ? [
                {
                  key: focusKey,
                  label: focusKey === "debit" ? "Tally Debit (₹)" : focusKey === "credit" ? "Tally Credit (₹)" : "Closing Due (₹)",
                  color: focusKey === "closing" ? "#e11d48" : "#0f766e",
                },
              ]
            : [
                { key: "debit", label: "Billed / Debit (₹)", color: "#0f766e" },
                { key: "credit", label: "Collected / Credit (₹)", color: "#0284c7" },
                { key: "closing", label: "Closing Due (₹)", color: "#e11d48" },
              ],
        data: zones.map((z) => ({
          zone: z.zone,
          debit: Math.round(z.debit),
          credit: Math.round(z.credit),
          closing: Math.round(z.closing),
        })),
      },
      table: {
        columns: [
          { key: "zone", label: "Tally Zone", align: "left", format: "text" },
          { key: "parties", label: "Parties", align: "right", format: "number" },
          { key: "opening", label: "Opening (₹)", align: "right", format: "inr" },
          { key: "debit", label: "Debit / Billed (₹)", align: "right", format: "inr" },
          { key: "credit", label: "Credit / Coll (₹)", align: "right", format: "inr" },
          { key: "closing", label: "Closing Due (₹)", align: "right", format: "inr" },
          { key: "share", label: "Due Share %", align: "right", format: "percent" },
        ],
        rows: zones.map((z) => ({
          zone: z.zone,
          parties: z.parties,
          opening: Math.round(z.opening),
          debit: Math.round(z.debit),
          credit: Math.round(z.credit),
          closing: Math.round(z.closing),
          share: Number((totClosing > 0 ? (z.closing / totClosing) * 100 : 0).toFixed(1)),
        })),
        totalsRow: {
          zone: "TOTAL",
          parties: tallyLedgers.length,
          opening: Math.round(totOpening),
          debit: Math.round(totDebit),
          credit: Math.round(totCredit),
          closing: Math.round(totClosing),
          share: 100,
        },
      },
      followUps: intent.followUps ?? [
        "Which parties have the biggest mismatch between Tally and Daily Sales?",
        "Top 10 Tally debtors by closing balance",
      ],
      engine,
    };
  }

  if (intent.groupBy === "tally_reconciliation") {
    const crmByInst = new Map<string, number>();
    for (const inv of allInvoices) {
      const k = inv.institute_name.trim().toLowerCase();
      crmByInst.set(k, (crmByInst.get(k) ?? 0) + inv.net_total);
    }

    const reconciled = tallyLedgers
      .map((l) => {
        const crmBilled = l.crm_institute_name
          ? crmByInst.get(l.crm_institute_name.trim().toLowerCase()) ?? 0
          : 0;
        const variance = l.debit_billed - crmBilled;
        return {
          party: l.tally_party_name,
          crmInstitute: l.crm_institute_name || "Unmapped",
          zone: formatShortZoneName(l.zone_group),
          tallyDebit: Math.round(l.debit_billed),
          crmBilled: Math.round(crmBilled),
          variance: Math.round(variance),
          absVariance: Math.abs(variance),
          closing: Math.round(l.closing_balance),
        };
      })
      .sort((a, b) => b.absVariance - a.absVariance);

    const limit = intent.limit ?? 12;
    const top = reconciled.slice(0, limit);
    const totalCrmBilled = allInvoices.reduce((s, i) => s + i.net_total, 0);
    const mappedCount = tallyLedgers.filter((l) => Boolean(l.crm_institute_name)).length;

    return {
      answer: `Tally vs. Daily Sales CRM Reconciliation (${mappedCount}/${tallyLedgers.length} parties mapped): Official Tally Debit is ${formatINR(totDebit)} vs. Daily Sales CRM Billed ${formatINR(totalCrmBilled)} (net difference ${formatINR(totDebit - totalCrmBilled)}). ${
        top[0] ? `${top[0].party} has the largest absolute variance at ${formatINR(top[0].variance)}.` : ""
      }`,
      kpis: [
        { label: "Tally Official Billed", value: formatINR(totDebit), tone: "teal" },
        { label: "Daily Sales CRM Billed", value: formatINR(totalCrmBilled), tone: "emerald" },
        { label: "Net Variance", value: formatINR(totDebit - totalCrmBilled), subtext: `${mappedCount}/${tallyLedgers.length} mapped`, tone: "amber" },
        { label: "Tally Closing Due", value: formatINR(totClosing), tone: "rose" },
      ],
      chart: {
        type: intent.chartType === "pie" || intent.chartType === "donut" ? "bar" : intent.chartType,
        title: `Top ${top.length} Parties by Tally vs. Daily Sales Variance`,
        xKey: "party",
        valueFormat: "inr",
        series: [
          { key: "tallyDebit", label: "Tally Debit (₹)", color: "#0f766e" },
          { key: "crmBilled", label: "CRM Billed (₹)", color: "#0284c7" },
        ],
        data: top.map((r) => ({
          party: r.party.length > 20 ? r.party.slice(0, 18) + "…" : r.party,
          tallyDebit: r.tallyDebit,
          crmBilled: r.crmBilled,
        })),
      },
      table: {
        columns: [
          { key: "party", label: "Tally Party", align: "left", format: "text" },
          { key: "crmInstitute", label: "CRM Institute", align: "left", format: "text" },
          { key: "zone", label: "Zone", align: "left", format: "text" },
          { key: "tallyDebit", label: "Tally Debit", align: "right", format: "inr" },
          { key: "crmBilled", label: "CRM Billed", align: "right", format: "inr" },
          { key: "variance", label: "Variance", align: "right", format: "inr" },
          { key: "closing", label: "Tally Closing Due", align: "right", format: "inr" },
        ],
        rows: top,
      },
      followUps: intent.followUps ?? [
        "Show zone-wise closing dues from Tally as a pie chart",
        "Top 10 Tally debtors by closing balance",
      ],
      engine,
    };
  }

  // tally_party
  const sortedParties = [...tallyLedgers].sort((a, b) =>
    intent.metric === "revenue"
      ? b.debit_billed - a.debit_billed
      : intent.metric === "collection"
      ? b.credit_collected - a.credit_collected
      : b.closing_balance - a.closing_balance
  );
  const limit = intent.limit ?? 10;
  const top = sortedParties.slice(0, limit);

  return {
    answer: `Top ${top.length} Tally debtor parties out of ${tallyLedgers.length} ledgers (Official Closing Due total: ${formatINR(totClosing)}). ${
      top[0] ? `${top[0].tally_party_name} (${formatShortZoneName(top[0].zone_group)}) leads with ${formatINR(top[0].closing_balance)} closing due.` : ""
    }`,
    kpis: tallyKpis,
    chart: {
      type: intent.chartType,
      title: `Top ${top.length} Tally Debtors by Closing Due`,
      xKey: "party",
      valueFormat: "inr",
      series:
        intent.chartType === "pie" || intent.chartType === "donut"
          ? [{ key: "closing", label: "Closing Due (₹)", color: "#e11d48" }]
          : [
              { key: "closing", label: "Closing Due (₹)", color: "#e11d48" },
              { key: "debit", label: "Tally Debit (₹)", color: "#0f766e" },
            ],
      data: top.map((p) => ({
        party: p.tally_party_name.length > 20 ? p.tally_party_name.slice(0, 18) + "…" : p.tally_party_name,
        closing: Math.round(p.closing_balance),
        debit: Math.round(p.debit_billed),
      })),
    },
    table: {
      columns: [
        { key: "party", label: "Tally Party", align: "left", format: "text" },
        { key: "zone", label: "Zone", align: "left", format: "text" },
        { key: "crmInstitute", label: "CRM Institute", align: "left", format: "text" },
        { key: "opening", label: "Opening", align: "right", format: "inr" },
        { key: "debit", label: "Debit", align: "right", format: "inr" },
        { key: "credit", label: "Credit", align: "right", format: "inr" },
        { key: "closing", label: "Closing Due", align: "right", format: "inr" },
      ],
      rows: top.map((p) => ({
        party: p.tally_party_name,
        zone: formatShortZoneName(p.zone_group),
        crmInstitute: p.crm_institute_name || "Unmapped",
        opening: Math.round(p.opening_balance),
        debit: Math.round(p.debit_billed),
        credit: Math.round(p.credit_collected),
        closing: Math.round(p.closing_balance),
      })),
    },
    followUps: intent.followUps ?? [
      "Show zone-wise closing dues from Tally as a pie chart",
      "Which parties have the biggest mismatch between Tally and Daily Sales?",
    ],
    engine,
  };
}

function executeUnifiedLedgerIntent(
  allInvoices: InvoiceRecord[],
  distributorDirectory: DistributorDirectoryEntry[],
  tallyLedgers: TallyDebtorLedger[],
  partyLedgerEntries: PartyLedgerEntryRecord[],
  intent: AnalyticsIntent,
  engine: "gemini" | "deterministic"
): AiAnalyticsResponse {
  const sources = {
    invoices: allInvoices,
    distributorDirectory,
    tallyLedgers,
    partyLedgerEntries,
  };

  if (intent.institutes && intent.institutes.length === 1) {
    const ledger = buildUnifiedPartyLedger(intent.institutes[0], sources);
    const s = ledger.summary;
    const recentRows = ledger.entries.slice(-30);
    return {
      answer: `Unified Party Ledger for ${s.partyName} (${s.partyType}${s.division !== "Unassigned" ? ` • ${s.division}` : ""}): Opening Balance ${formatINR(s.openingBalance)} + CRM Sales ${formatINR(s.billedBase)} = Total Debit ${formatINR(s.totalDebit)}; Total Credits (Paid + Receipts + Cr Notes) ${formatINR(s.totalCredit)}, leaving Net Closing Balance ${formatINR(s.netClosingBalance)}.`,
      kpis: [
        { label: "Opening Bal", value: formatINR(s.openingBalance), subtext: `Terms: ${s.creditDays}d`, tone: "default" },
        { label: "Total Debit", value: formatINR(s.totalDebit), subtext: `${s.invoiceCount} invoices`, tone: "teal" },
        { label: "Total Credit", value: formatINR(s.totalCredit), subtext: "Payments + UTR + CrN", tone: "emerald" },
        { label: "Closing Balance", value: formatINR(s.netClosingBalance), subtext: s.zone !== "—" ? s.zone : undefined, tone: s.netClosingBalance > 0 ? "rose" : "emerald" },
      ],
      chart: {
        type: "bar",
        title: `FIFO Ageing Breakdown — ${s.partyName}`,
        xKey: "bucket",
        valueFormat: "inr",
        series: [{ key: "due", label: "Outstanding (₹)", color: "#e11d48" }],
        data: [
          { bucket: "0-30 Days", due: Math.round(s.ageing.bucket0_30) },
          { bucket: "31-60 Days", due: Math.round(s.ageing.bucket31_60) },
          { bucket: "61-90 Days", due: Math.round(s.ageing.bucket61_90) },
          { bucket: "90+ Days", due: Math.round(s.ageing.bucket90Plus) },
        ],
      },
      table: {
        columns: [
          { key: "date", label: "Date", align: "left", format: "text" },
          { key: "type", label: "Voucher Type", align: "left", format: "text" },
          { key: "ref", label: "Ref / Invoice", align: "left", format: "text" },
          { key: "debit", label: "Debit (₹)", align: "right", format: "inr" },
          { key: "credit", label: "Credit (₹)", align: "right", format: "inr" },
          { key: "balance", label: "Running Bal (₹)", align: "right", format: "inr" },
        ],
        rows: recentRows.map((e) => ({
          date: e.date,
          type: e.voucherType,
          ref: e.voucherRef,
          debit: Math.round(e.debit),
          credit: Math.round(e.credit),
          balance: Math.round(e.runningBalance),
        })),
        totalsRow: {
          date: "CLOSING",
          type: `${ledger.entries.length} rows`,
          ref: "",
          debit: Math.round(s.totalDebit),
          credit: Math.round(s.totalCredit),
          balance: Math.round(s.netClosingBalance),
        },
      },
      followUps: intent.followUps ?? [
        "Top 10 parties by unified closing balance",
        "Show division-wise revenue split as a pie chart",
      ],
      engine,
    };
  }

  let summaries = computeUnifiedPartySummaries(sources);
  if (intent.division && intent.division !== "ALL") {
    summaries = summaries.filter((s) => s.division.toLowerCase() === intent.division!.toLowerCase());
  }
  if (intent.onlyDue) {
    summaries = summaries.filter((s) => s.netClosingBalance > 0);
  }

  const sortMetric = intent.metric === "revenue" ? "totalDebit" : intent.metric === "collection" ? "totalCredit" : "netClosingBalance";
  summaries.sort((a, b) => b[sortMetric] - a[sortMetric]);

  const limit = intent.limit ?? 12;
  const top = summaries.slice(0, limit);
  const totOpening = summaries.reduce((s, p) => s + p.openingBalance, 0);
  const totDebit = summaries.reduce((s, p) => s + p.totalDebit, 0);
  const totCredit = summaries.reduce((s, p) => s + p.totalCredit, 0);
  const totClosing = summaries.reduce((s, p) => s + p.netClosingBalance, 0);

  return {
    answer: `Across ${summaries.length} unified party ledgers (Distributor Directory + CRM Sales + UTR Receipts): Opening Balance is ${formatINR(totOpening)}, Total Debit is ${formatINR(totDebit)}, Total Credit is ${formatINR(totCredit)}, and Net Closing Receivable is ${formatINR(totClosing)}.${
      top[0] ? ` ${top[0].partyName} has the highest ${sortMetric === "totalDebit" ? "total debit" : sortMetric === "totalCredit" ? "total credit" : "closing balance"} at ${formatINR(top[0][sortMetric])}.` : ""
    }`,
    kpis: [
      { label: "Opening Balances", value: formatINR(totOpening), subtext: `${distributorDirectory.length} in directory`, tone: "default" },
      { label: "Total Debit", value: formatINR(totDebit), subtext: "Opening + CRM Billed", tone: "teal" },
      { label: "Total Credit", value: formatINR(totCredit), subtext: "Paid + UTR + CrN", tone: "emerald" },
      { label: "Net Closing Due", value: formatINR(totClosing), subtext: `${summaries.filter((s) => s.netClosingBalance > 0).length} open parties`, tone: "rose" },
    ],
    chart: {
      type: intent.chartType === "pie" || intent.chartType === "donut" ? intent.chartType : "bar",
      title: `Top ${top.length} Parties — Unified Ledger Closing Balances`,
      xKey: "party",
      valueFormat: "inr",
      series:
        intent.chartType === "pie" || intent.chartType === "donut"
          ? [{ key: "closing", label: "Closing Bal (₹)", color: "#e11d48" }]
          : [
              { key: "debit", label: "Total Debit (₹)", color: "#0f766e" },
              { key: "credit", label: "Total Credit (₹)", color: "#0284c7" },
              { key: "closing", label: "Closing Bal (₹)", color: "#e11d48" },
            ],
      data: top.map((p) => ({
        party: p.partyName.length > 20 ? p.partyName.slice(0, 18) + "…" : p.partyName,
        debit: Math.round(p.totalDebit),
        credit: Math.round(p.totalCredit),
        closing: Math.round(p.netClosingBalance),
      })),
    },
    table: {
      columns: [
        { key: "rank", label: "#", align: "left", format: "number" },
        { key: "party", label: "Party / Distributor", align: "left", format: "text" },
        { key: "division", label: "Division", align: "left", format: "text" },
        { key: "opening", label: "Opening (₹)", align: "right", format: "inr" },
        { key: "billed", label: "CRM Sales (₹)", align: "right", format: "inr" },
        { key: "credit", label: "Total Credit (₹)", align: "right", format: "inr" },
        { key: "closing", label: "Closing Bal (₹)", align: "right", format: "inr" },
      ],
      rows: top.map((p, i) => ({
        rank: i + 1,
        party: p.partyName,
        division: p.division,
        opening: Math.round(p.openingBalance),
        billed: Math.round(p.billedBase),
        credit: Math.round(p.totalCredit),
        closing: Math.round(p.netClosingBalance),
      })),
      totalsRow: {
        rank: "",
        party: `ALL (${summaries.length} parties)`,
        division: "",
        opening: Math.round(totOpening),
        billed: Math.round(summaries.reduce((s, p) => s + p.billedBase, 0)),
        credit: Math.round(totCredit),
        closing: Math.round(totClosing),
      },
    },
    followUps: intent.followUps ?? [
      "Which parties have the biggest mismatch between Tally and Daily Sales?",
      "Show total doctor payouts by surgeon",
    ],
    engine,
  };
}

export function executeAnalyticsIntent(
  allInvoices: InvoiceRecord[],
  intent: AnalyticsIntent,
  engine: "gemini" | "deterministic",
  tallyLedgers: TallyDebtorLedger[] = [],
  distributorDirectory: DistributorDirectoryEntry[] = [],
  partyLedgerEntries: PartyLedgerEntryRecord[] = []
): AiAnalyticsResponse {
  if (
    intent.groupBy === "tally_zone" ||
    intent.groupBy === "tally_party" ||
    intent.groupBy === "tally_reconciliation"
  ) {
    return executeTallyAnalyticsIntent(allInvoices, tallyLedgers, intent, engine);
  }

  if (intent.groupBy === "unified_ledger") {
    return executeUnifiedLedgerIntent(
      allInvoices,
      distributorDirectory,
      tallyLedgers,
      partyLedgerEntries,
      intent,
      engine
    );
  }

  const filtered = filterInvoices(allInvoices, intent);
  const scope = describeScope(intent);

  const totals = filtered.reduce(
    (acc, inv) => {
      acc.billed += inv.net_total;
      acc.collected += inv.paid_amount;
      acc.due += inv.pending_due;
      acc.base += inv.base_amount;
      acc.cr += inv.cr_note;
      acc.payout += Number(inv.doctor_payout || 0);
      acc.units += inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
      return acc;
    },
    { billed: 0, collected: 0, due: 0, base: 0, cr: 0, payout: 0, units: 0 }
  );
  const efficiency = totals.billed > 0 ? (totals.collected / totals.billed) * 100 : 0;

  if (filtered.length === 0) {
    return {
      answer: `No surgical invoices matched your criteria${scope} in the CRM.`,
      kpis: [
        { label: "Matching Invoices", value: "0", tone: "default" },
        { label: "Net Billed", value: "₹0", tone: "teal" },
      ],
      followUps: intent.followUps ?? [
        "Show division-wise revenue split as a pie chart",
        "Month-on-month billed vs collected graph for April to October 2026",
        "Top 10 institutes by pending dues",
      ],
      engine,
    };
  }

  const baseKpis: AiKpiCard[] = [
    {
      label: "Net Billed",
      value: formatINR(totals.billed),
      subtext: `${filtered.length} invoices • ${totals.units} units`,
      tone: "teal",
    },
    {
      label: "Collected",
      value: formatINR(totals.collected),
      subtext: `${formatPercent(efficiency)} efficiency`,
      tone: "emerald",
    },
    {
      label: "Pending Due",
      value: formatINR(totals.due),
      subtext: `${filtered.filter((i) => i.pending_due > 0).length} open invoices`,
      tone: totals.due > 0 ? "rose" : "default",
    },
  ];

  // 1. DIVISION SPLIT
  if (intent.groupBy === "division") {
    const exec = computeExecutiveSummary(filtered);
    const activeDivs = exec.divisions.filter((d) => d.invoiceCount > 0 || intent.division === "ALL");
    const topDiv = [...activeDivs].sort((a, b) => b.billed - a.billed)[0];

    return {
      answer: `Total net billing${scope} is ${formatINR(totals.billed)} across ${filtered.length} surgical invoices (${totals.units} units). ${
        topDiv ? `${topDiv.division} leads with ${formatINR(topDiv.billed)} (${formatPercent(topDiv.sharePercent)} share).` : ""
      }`,
      kpis: [
        ...baseKpis,
        ...(topDiv
          ? [{ label: "Top Division", value: topDiv.division, subtext: formatPercent(topDiv.sharePercent), tone: "amber" as const }]
          : []),
      ],
      chart: {
        type: intent.chartType,
        title: `Division-Wise Revenue Split${scope}`,
        xKey: "division",
        valueFormat: "inr",
        series:
          intent.chartType === "pie" || intent.chartType === "donut"
            ? [{ key: "billed", label: "Net Billed (₹)", color: "#0f766e" }]
            : [
                { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
                { key: "collected", label: "Collected (₹)", color: "#0284c7" },
                { key: "due", label: "Pending Due (₹)", color: "#e11d48" },
              ],
        data: activeDivs.map((d) => ({
          division: d.division,
          billed: Math.round(d.billed),
          collected: Math.round(d.collected),
          due: Math.round(d.due),
          cases: d.invoiceCount,
          units: d.unitsSold,
        })),
      },
      table: {
        columns: [
          { key: "division", label: "Division", align: "left", format: "text" },
          { key: "cases", label: "Cases", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "collected", label: "Collected", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
          { key: "share", label: "Share %", align: "right", format: "percent" },
          { key: "efficiency", label: "Efficiency %", align: "right", format: "percent" },
        ],
        rows: activeDivs.map((d) => ({
          division: d.division,
          cases: d.invoiceCount,
          units: d.unitsSold,
          billed: Math.round(d.billed),
          collected: Math.round(d.collected),
          due: Math.round(d.due),
          share: Number(d.sharePercent.toFixed(1)),
          efficiency: Number(d.efficiency.toFixed(1)),
        })),
        totalsRow: {
          division: "TOTAL",
          cases: filtered.length,
          units: totals.units,
          billed: Math.round(totals.billed),
          collected: Math.round(totals.collected),
          due: Math.round(totals.due),
          share: 100,
          efficiency: Number(efficiency.toFixed(1)),
        },
      },
      followUps: intent.followUps ?? [
        "Top 20 doctors in Arthroscopy by sales value",
        "Month-on-month billed vs collected graph for April to October 2026",
        "Manufacturer breakdown across all divisions",
      ],
      engine,
    };
  }

  // 2. MONTH-ON-MONTH
  if (intent.groupBy === "month") {
    const exec = computeExecutiveSummary(filtered);
    const fromK = intent.fromMonth || "2026-04";
    const toK = intent.toMonth || "2027-03";
    const months = exec.monthly.filter((m) => m.monthKey >= fromK && m.monthKey <= toK);
    const displayMonths =
      intent.fromMonth || intent.toMonth ? months : months.filter((m) => m.invoiceCount > 0 || m.monthKey <= "2026-12");

    const bestMonth = [...displayMonths].sort((a, b) => b.billed - a.billed)[0];
    const isEff = intent.metric === "efficiency";
    const isPayout = intent.metric === "doctor_payout";

    return {
      answer: isPayout
        ? `Across ${displayMonths.length} months${scope}, total Doctor Payouts equal ${formatINR(totals.payout)} on ${formatINR(totals.billed)} net billed.`
        : `Across ${displayMonths.length} months${scope}, Emsurg billed ${formatINR(totals.billed)}, collected ${formatINR(totals.collected)} (${formatPercent(efficiency)} collection efficiency), with ${formatINR(totals.due)} pending due.${
            bestMonth && bestMonth.billed > 0
              ? ` Peak billing month was ${bestMonth.financialMonth} at ${formatINR(bestMonth.billed)}.`
              : ""
          }`,
      kpis: [
        ...baseKpis,
        ...(isPayout
          ? [{ label: "Doctor Payouts", value: formatINR(totals.payout), subtext: `${filtered.filter((i) => Number(i.doctor_payout || 0) > 0).length} cases`, tone: "amber" as const }]
          : bestMonth && bestMonth.billed > 0
          ? [{ label: "Peak Month", value: bestMonth.shortLabel, subtext: formatINR(bestMonth.billed), tone: "amber" as const }]
          : []),
      ],
      chart: {
        type: intent.chartType,
        title: isEff
          ? `Monthly Collection Efficiency Trend${scope}`
          : isPayout
          ? `Month-on-Month Doctor Payouts${scope}`
          : `Month-on-Month Billed vs. Collected${scope}`,
        xKey: "month",
        valueFormat: isEff ? "percent" : "inr",
        series: isEff
          ? [{ key: "efficiency", label: "Efficiency %", color: "#0f766e" }]
          : isPayout
          ? [{ key: "doctorPayout", label: "Doctor Payouts (₹)", color: "#8b5cf6" }]
          : [
              { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
              { key: "collected", label: "Collected (₹)", color: "#0284c7" },
              { key: "due", label: "Pending Due (₹)", color: "#e11d48" },
            ],
        data: displayMonths.map((m) => ({
          month: m.shortLabel,
          billed: Math.round(m.billed),
          collected: Math.round(m.collected),
          due: Math.round(m.due),
          doctorPayout: Math.round(m.doctorPayout),
          efficiency: Number(m.efficiency.toFixed(1)),
          cases: m.invoiceCount,
          units: m.unitsSold,
        })),
      },
      table: {
        columns: [
          { key: "financialMonth", label: "Financial Month", align: "left", format: "text" },
          { key: "cases", label: "Cases", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "collected", label: "Collected", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
          { key: "doctorPayout", label: "Dr Payout", align: "right", format: "inr" },
          { key: "efficiency", label: "Efficiency %", align: "right", format: "percent" },
        ],
        rows: displayMonths.map((m) => ({
          financialMonth: m.financialMonth,
          cases: m.invoiceCount,
          units: m.unitsSold,
          billed: Math.round(m.billed),
          collected: Math.round(m.collected),
          due: Math.round(m.due),
          doctorPayout: Math.round(m.doctorPayout),
          efficiency: Number(m.efficiency.toFixed(1)),
        })),
        totalsRow: {
          financialMonth: "PERIOD TOTAL",
          cases: filtered.length,
          units: totals.units,
          billed: Math.round(totals.billed),
          collected: Math.round(totals.collected),
          due: Math.round(totals.due),
          doctorPayout: Math.round(totals.payout),
          efficiency: Number(efficiency.toFixed(1)),
        },
      },
      followUps: intent.followUps ?? [
        "Show monthly collection efficiency % as a line graph",
        "Top 10 institutes by pending dues",
        "Show division-wise revenue split as a pie chart",
      ],
      engine,
    };
  }

  // 3. INSTITUTES RANKING / PENDING DUES
  if (intent.groupBy === "institute") {
    const ranks = computeInstituteAnalytics(filtered);
    const sorted = [...ranks].sort((a, b) => {
      if (intent.metric === "pending_due") return b.due - a.due;
      if (intent.metric === "collection") return b.collected - a.collected;
      if (intent.metric === "units") return b.unitsSold - a.unitsSold;
      if (intent.metric === "cases") return b.invoiceCount - a.invoiceCount;
      return b.billed - a.billed;
    });
    const limit = intent.limit ?? 10;
    const top = sorted.slice(0, limit);
    const leader = top[0];

    return {
      answer: `${ranks.length} institutes/distributors recorded activity${scope}. ${
        leader
          ? intent.metric === "pending_due"
            ? `${leader.instituteName} carries the highest pending due at ${formatINR(leader.due)} (out of ${formatINR(totals.due)} total pending across top ${top.length}).`
            : `${leader.instituteName} ranks #1 with ${formatINR(leader.billed)} billed across ${leader.invoiceCount} cases (${leader.unitsSold} units).`
          : ""
      }`,
      kpis: [
        ...baseKpis,
        ...(leader
          ? [
              {
                label: intent.metric === "pending_due" ? "Highest Due Party" : "Top Institute",
                value: leader.instituteName,
                subtext: formatINR(intent.metric === "pending_due" ? leader.due : leader.billed),
                tone: "amber" as const,
              },
            ]
          : []),
      ],
      chart: {
        type: intent.chartType,
        title:
          intent.metric === "pending_due"
            ? `Top ${top.length} Institutes by Pending Dues${scope}`
            : `Top ${top.length} Institutes by Sales Value${scope}`,
        xKey: "institute",
        valueFormat: "inr",
        series:
          intent.chartType === "pie" || intent.chartType === "donut"
            ? [
                {
                  key: intent.metric === "pending_due" ? "due" : "billed",
                  label: intent.metric === "pending_due" ? "Pending Due (₹)" : "Net Billed (₹)",
                  color: intent.metric === "pending_due" ? "#e11d48" : "#0f766e",
                },
              ]
            : intent.metric === "pending_due"
            ? [
                { key: "due", label: "Pending Due (₹)", color: "#e11d48" },
                { key: "collected", label: "Collected (₹)", color: "#10b981" },
              ]
            : [
                { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
                { key: "collected", label: "Collected (₹)", color: "#0284c7" },
              ],
        data: top.map((r) => ({
          institute: r.instituteName.length > 22 ? r.instituteName.slice(0, 20) + "…" : r.instituteName,
          billed: Math.round(r.billed),
          collected: Math.round(r.collected),
          due: Math.round(r.due),
        })),
      },
      table: {
        columns: [
          { key: "rank", label: "#", align: "left", format: "number" },
          { key: "institute", label: "Institute / Hospital", align: "left", format: "text" },
          { key: "cases", label: "Invoices", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "collected", label: "Collected", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
          { key: "efficiency", label: "Efficiency %", align: "right", format: "percent" },
        ],
        rows: top.map((r, i) => ({
          rank: i + 1,
          institute: r.instituteName,
          cases: r.invoiceCount,
          units: r.unitsSold,
          billed: Math.round(r.billed),
          collected: Math.round(r.collected),
          due: Math.round(r.due),
          efficiency: Number(r.efficiency.toFixed(1)),
        })),
        totalsRow: {
          rank: "",
          institute: `TOTAL (Top ${top.length})`,
          cases: top.reduce((s, r) => s + r.invoiceCount, 0),
          units: top.reduce((s, r) => s + r.unitsSold, 0),
          billed: Math.round(top.reduce((s, r) => s + r.billed, 0)),
          collected: Math.round(top.reduce((s, r) => s + r.collected, 0)),
          due: Math.round(top.reduce((s, r) => s + r.due, 0)),
          efficiency: Number(
            (
              (top.reduce((s, r) => s + r.collected, 0) /
                Math.max(1, top.reduce((s, r) => s + r.billed, 0))) *
              100
            ).toFixed(1)
          ),
        },
      },
      followUps: intent.followUps ?? [
        "Show receivables ageing analysis (0-30, 31-60, 61-90, 90+ days)",
        "Top 20 doctors in Arthroscopy by sales value",
        "Show division-wise revenue split as a pie chart",
      ],
      engine,
    };
  }

  // 4. DOCTORS LEADERBOARD / CASE-SPECIFIC QUANTITY
  if (intent.groupBy === "doctor") {
    const docs = computeDoctorAnalytics(filtered, {
      division: intent.division,
      fromMonth: intent.fromMonth,
      toMonth: intent.toMonth,
    });

    // If user asked by quantity/cases, sort accordingly (still compute full leaderboard up to 20/50)
    const docMap = new Map<
      string,
      {
        doctorName: string;
        cases: number;
        units: number;
        billed: number;
        collected: number;
        due: number;
        doctorPayout: number;
        doctorPayoutPaid: number;
        doctorPayoutPending: number;
        topCaseType: string;
        topInstitute: string;
        byCaseQty: Record<string, number>;
      }
    >();

    for (const inv of filtered) {
      if (!inv.doctor_name || !inv.doctor_name.trim()) continue;
      const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
      const payout = Number(inv.doctor_payout || 0);
      const caseLabel = (inv.case_type_name || "").trim() || "Direct Sale";
      if (!docMap.has(inv.doctor_name)) {
        const match = docs.find((d) => d.doctorName === inv.doctor_name);
        docMap.set(inv.doctor_name, {
          doctorName: inv.doctor_name,
          cases: 0,
          units: 0,
          billed: 0,
          collected: 0,
          due: 0,
          doctorPayout: 0,
          doctorPayoutPaid: 0,
          doctorPayoutPending: 0,
          topCaseType: match?.topCaseType ?? caseLabel,
          topInstitute: match?.topInstitute ?? inv.institute_name,
          byCaseQty: {},
        });
      }
      const d = docMap.get(inv.doctor_name)!;
      d.cases += 1;
      d.units += qty;
      d.billed += inv.net_total;
      d.collected += inv.paid_amount;
      d.due += inv.pending_due;
      d.doctorPayout += payout;
      if (payout > 0) {
        if (inv.doctor_payout_status === "paid") d.doctorPayoutPaid += payout;
        else d.doctorPayoutPending += payout;
      }
      d.byCaseQty[caseLabel] = (d.byCaseQty[caseLabel] ?? 0) + qty;
    }

    const sortedDocs = Array.from(docMap.values()).sort((a, b) => {
      if (intent.metric === "doctor_payout") return b.doctorPayout - a.doctorPayout || b.billed - a.billed;
      if (intent.metric === "units") return b.units - a.units || b.billed - a.billed;
      if (intent.metric === "cases") return b.cases - a.cases || b.units - a.units;
      if (intent.metric === "pending_due") return b.due - a.due;
      return b.billed - a.billed;
    });

    const limit = intent.limit ?? 20;
    const top = sortedDocs.slice(0, limit);
    const leader = top[0];
    const hasSpecificCases = Boolean(intent.caseTypes && intent.caseTypes.length > 0);
    const isPayoutQuery = intent.metric === "doctor_payout";
    const chartMetricIsQty =
      !isPayoutQuery && (intent.metric === "units" || intent.metric === "cases" || hasSpecificCases);

    const caseKeys = hasSpecificCases
      ? Array.from(new Set(filtered.filter((i) => i.doctor_name?.trim()).map((i) => (i.case_type_name || "").trim() || "Direct Sale")))
      : [];

    return {
      answer: isPayoutQuery
        ? `Total Doctor Payouts${scope} stand at ${formatINR(totals.payout)} across ${sortedDocs.filter((d) => d.doctorPayout > 0).length} surgeons (${formatINR(sortedDocs.reduce((s, d) => s + d.doctorPayoutPaid, 0))} paid, ${formatINR(sortedDocs.reduce((s, d) => s + d.doctorPayoutPending, 0))} pending).${
            leader ? ` ${leader.doctorName} leads payouts with ${formatINR(leader.doctorPayout)}.` : ""
          }`
        : `${sortedDocs.length} doctors performed ${filtered.length} surgical cases totaling ${totals.units} units (${formatINR(totals.billed)} net billed)${scope}.${
            leader
              ? ` ${leader.doctorName} leads with ${leader.units} units across ${leader.cases} cases (${formatINR(leader.billed)}).`
              : ""
          }`,
      kpis: [
        {
          label: "Active Doctors",
          value: String(sortedDocs.length),
          subtext: `${filtered.length} total cases`,
          tone: "teal",
        },
        isPayoutQuery
          ? {
              label: "Total Dr Payouts",
              value: formatINR(totals.payout),
              subtext: `Pending ${formatINR(sortedDocs.reduce((s, d) => s + d.doctorPayoutPending, 0))}`,
              tone: "amber",
            }
          : {
              label: "Total Units (QTY)",
              value: String(totals.units),
              subtext: `Avg ${(totals.units / Math.max(1, sortedDocs.length)).toFixed(1)} units/doctor`,
              tone: "emerald",
            },
        {
          label: "Net Billed",
          value: formatINR(totals.billed),
          subtext: `${formatPercent(efficiency)} collected`,
          tone: "default",
        },
        ...(leader
          ? [
              {
                label: "#1 Surgeon",
                value: leader.doctorName,
                subtext: isPayoutQuery
                  ? `${formatINR(leader.doctorPayout)} payout`
                  : `${leader.units} units • ${formatINR(leader.billed)}`,
                tone: "amber" as const,
              },
            ]
          : []),
      ],
      chart: {
        type: caseKeys.length > 1 && intent.chartType === "bar" ? "stacked_bar" : intent.chartType,
        title: isPayoutQuery
          ? `Doctor Payouts Breakdown${scope}`
          : chartMetricIsQty
          ? `Doctor Activity by Quantity & Cases${scope}`
          : `Top ${top.length} Doctors by Sales Value${scope}`,
        xKey: "doctor",
        valueFormat: chartMetricIsQty ? "number" : "inr",
        series:
          isPayoutQuery
            ? [
                { key: "payoutPaid", label: "Payout Paid (₹)", color: "#10b981" },
                { key: "payoutPending", label: "Payout Pending (₹)", color: "#f59e0b" },
              ]
            : caseKeys.length > 1 && (intent.chartType === "bar" || intent.chartType === "stacked_bar")
            ? caseKeys.map((ck, idx) => ({
                key: ck,
                label: `${ck} (Units)`,
                color: CHART_PALETTE[idx % CHART_PALETTE.length],
              }))
            : chartMetricIsQty
            ? [
                { key: "units", label: "Units (QTY)", color: "#0f766e" },
                { key: "cases", label: "Cases", color: "#0284c7" },
              ]
            : [
                { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
                { key: "collected", label: "Collected (₹)", color: "#0284c7" },
              ],
        data: top.slice(0, 12).map((d) => {
          const row: Record<string, string | number> = {
            doctor: d.doctorName,
            units: d.units,
            cases: d.cases,
            billed: Math.round(d.billed),
            collected: Math.round(d.collected),
            payoutPaid: Math.round(d.doctorPayoutPaid),
            payoutPending: Math.round(d.doctorPayoutPending),
          };
          for (const ck of caseKeys) {
            row[ck] = d.byCaseQty[ck] ?? 0;
          }
          return row;
        }),
      },
      table: {
        columns: [
          { key: "rank", label: "#", align: "left", format: "number" },
          { key: "doctor", label: "Doctor Name", align: "left", format: "text" },
          { key: "topCase", label: "Top Case", align: "left", format: "text" },
          { key: "topInst", label: "Primary Institute", align: "left", format: "text" },
          { key: "cases", label: "Cases", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          ...caseKeys.map((ck) => ({
            key: `case_${ck}`,
            label: `${ck} Qty`,
            align: "right" as const,
            format: "number" as const,
          })),
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "payout", label: "Dr Payout", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
        ],
        rows: top.map((d, i) => {
          const r: Record<string, string | number> = {
            rank: i + 1,
            doctor: d.doctorName,
            topCase: d.topCaseType,
            topInst: d.topInstitute,
            cases: d.cases,
            units: d.units,
            billed: Math.round(d.billed),
            payout: Math.round(d.doctorPayout),
            due: Math.round(d.due),
          };
          for (const ck of caseKeys) {
            r[`case_${ck}`] = d.byCaseQty[ck] ?? 0;
          }
          return r;
        }),
        totalsRow: {
          rank: "",
          doctor: `TOTAL (${top.length} doctors)`,
          topCase: "—",
          topInst: "—",
          cases: top.reduce((s, d) => s + d.cases, 0),
          units: top.reduce((s, d) => s + d.units, 0),
          ...Object.fromEntries(
            caseKeys.map((ck) => [
              `case_${ck}`,
              top.reduce((s, d) => s + (d.byCaseQty[ck] ?? 0), 0),
            ])
          ),
          billed: Math.round(top.reduce((s, d) => s + d.billed, 0)),
          payout: Math.round(top.reduce((s, d) => s + d.doctorPayout, 0)),
          due: Math.round(top.reduce((s, d) => s + d.due, 0)),
        },
      },
      followUps: intent.followUps ?? [
        "Show top products sold in Arthroscopy",
        "Top 10 institutes by pending dues",
        "Month-on-month billed vs collected graph for April to October 2026",
      ],
      engine,
    };
  }

  // 5. PRODUCT / MANUFACTURER / CASE TYPE ANALYTICS
  if (intent.groupBy === "product" || intent.groupBy === "manufacturer" || intent.groupBy === "case_type") {
    const prod = computeProductAnalytics(filtered, {
      divisionFilter: intent.division && intent.division !== "ALL" ? intent.division : undefined,
    });

    if (intent.groupBy === "manufacturer") {
      const list = prod.byManufacturer;
      const topMfr = list[0];
      return {
        answer: `Product revenue across ${list.length} manufacturers${scope} totals ${formatINR(
          list.reduce((s, m) => s + m.revenue, 0)
        )} (${totals.units} units). ${
          topMfr ? `${topMfr.manufacturerName} leads with ${formatINR(topMfr.revenue)} (${formatPercent(topMfr.sharePercent)} share).` : ""
        }`,
        kpis: baseKpis,
        chart: {
          type: intent.chartType,
          title: `Manufacturer Revenue Mix${scope}`,
          xKey: "manufacturer",
          valueFormat: "inr",
          series: [{ key: "revenue", label: "Revenue (₹)", color: "#0f766e" }],
          data: list.map((m) => ({
            manufacturer: m.manufacturerName,
            revenue: Math.round(m.revenue),
            units: m.unitsSold,
          })),
        },
        table: {
          columns: [
            { key: "manufacturer", label: "Manufacturer", align: "left", format: "text" },
            { key: "invoices", label: "Invoices", align: "right", format: "number" },
            { key: "units", label: "Units Sold", align: "right", format: "number" },
            { key: "revenue", label: "Gross Item Revenue", align: "right", format: "inr" },
            { key: "share", label: "Share %", align: "right", format: "percent" },
          ],
          rows: list.map((m) => ({
            manufacturer: m.manufacturerName,
            invoices: m.invoiceCount,
            units: m.unitsSold,
            revenue: Math.round(m.revenue),
            share: Number(m.sharePercent.toFixed(1)),
          })),
        },
        followUps: intent.followUps ?? [
          "Top 10 products by revenue and units sold",
          "Show division-wise revenue split as a pie chart",
          "How many doctors performed REGENETEN or ANKLE cases and in what quantity?",
        ],
        engine,
      };
    }

    if (intent.groupBy === "case_type") {
      const list = prod.byCaseType;
      const topCase = list[0];
      return {
        answer: `${list.length} surgical case types recorded${scope}, totaling ${filtered.length} cases and ${totals.units} units (${formatINR(totals.billed)} net billed). ${
          topCase ? `${topCase.caseTypeName} leads at ${formatINR(topCase.billed)} across ${topCase.casesCount} cases.` : ""
        }`,
        kpis: baseKpis,
        chart: {
          type: intent.chartType,
          title: `Case Type Performance${scope}`,
          xKey: "caseType",
          valueFormat: intent.metric === "units" || intent.metric === "cases" ? "number" : "inr",
          series:
            intent.metric === "units" || intent.metric === "cases"
              ? [
                  { key: "units", label: "Units", color: "#0f766e" },
                  { key: "cases", label: "Cases", color: "#0284c7" },
                ]
              : [
                  { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
                  { key: "collected", label: "Collected (₹)", color: "#0284c7" },
                ],
          data: list.slice(0, 12).map((c) => ({
            caseType: c.caseTypeName,
            billed: Math.round(c.billed),
            collected: Math.round(c.collected),
            units: c.unitsSold,
            cases: c.casesCount,
          })),
        },
        table: {
          columns: [
            { key: "caseType", label: "Case Type", align: "left", format: "text" },
            { key: "cases", label: "Cases", align: "right", format: "number" },
            { key: "units", label: "Units", align: "right", format: "number" },
            { key: "billed", label: "Net Billed", align: "right", format: "inr" },
            { key: "collected", label: "Collected", align: "right", format: "inr" },
            { key: "due", label: "Pending Due", align: "right", format: "inr" },
          ],
          rows: list.map((c) => ({
            caseType: c.caseTypeName,
            cases: c.casesCount,
            units: c.unitsSold,
            billed: Math.round(c.billed),
            collected: Math.round(c.collected),
            due: Math.round(c.due),
          })),
        },
        followUps: intent.followUps ?? [
          "How many doctors performed REGENETEN or ANKLE cases and in what quantity?",
          "Top 20 doctors in Arthroscopy by sales value",
        ],
        engine,
      };
    }

    // Products
    const limit = intent.limit ?? 12;
    const list = [...prod.byProduct].sort((a, b) =>
      intent.metric === "units" ? b.unitsSold - a.unitsSold : b.revenue - a.revenue
    );
    const top = list.slice(0, limit);
    const topP = top[0];

    return {
      answer: `${list.length} distinct product SKUs were billed${scope} totaling ${totals.units} units. ${
        topP ? `${topP.productName} (${topP.manufacturerName}) leads with ${formatINR(topP.revenue)} across ${topP.unitsSold} units.` : ""
      }`,
      kpis: baseKpis,
      chart: {
        type: intent.chartType,
        title: `Top ${top.length} Products by ${intent.metric === "units" ? "Units Sold" : "Revenue"}${scope}`,
        xKey: "product",
        valueFormat: intent.metric === "units" ? "number" : "inr",
        series: [
          {
            key: intent.metric === "units" ? "units" : "revenue",
            label: intent.metric === "units" ? "Units Sold" : "Revenue (₹)",
            color: "#0f766e",
          },
        ],
        data: top.map((p) => ({
          product: p.productName.length > 22 ? p.productName.slice(0, 20) + "…" : p.productName,
          revenue: Math.round(p.revenue),
          units: p.unitsSold,
        })),
      },
      table: {
        columns: [
          { key: "rank", label: "#", align: "left", format: "number" },
          { key: "product", label: "Product SKU", align: "left", format: "text" },
          { key: "manufacturer", label: "Manufacturer", align: "left", format: "text" },
          { key: "invoices", label: "Invoices", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          { key: "revenue", label: "Revenue (₹)", align: "right", format: "inr" },
        ],
        rows: top.map((p, i) => ({
          rank: i + 1,
          product: p.productName,
          manufacturer: p.manufacturerName,
          invoices: p.invoiceCount,
          units: p.unitsSold,
          revenue: Math.round(p.revenue),
        })),
      },
      followUps: intent.followUps ?? [
        "Manufacturer breakdown across all divisions",
        "Show division-wise revenue split as a pie chart",
      ],
      engine,
    };
  }

  // 6. SALES REP PERFORMANCE
  if (intent.groupBy === "sales_rep") {
    const repMap = new Map<string, { rep: string; cases: number; units: number; billed: number; collected: number; due: number }>();
    for (const inv of filtered) {
      const qty = inv.items.reduce((s, it) => s + Number(it.qty || 0), 0);
      if (!repMap.has(inv.sales_rep_name)) {
        repMap.set(inv.sales_rep_name, { rep: inv.sales_rep_name, cases: 0, units: 0, billed: 0, collected: 0, due: 0 });
      }
      const r = repMap.get(inv.sales_rep_name)!;
      r.cases += 1;
      r.units += qty;
      r.billed += inv.net_total;
      r.collected += inv.paid_amount;
      r.due += inv.pending_due;
    }
    const list = Array.from(repMap.values()).sort((a, b) => b.billed - a.billed);
    return {
      answer: `${list.length} sales representatives managed ${filtered.length} surgical invoices${scope}. ${
        list[0] ? `${list[0].rep} leads with ${formatINR(list[0].billed)} billed (${list[0].cases} cases).` : ""
      }`,
      kpis: baseKpis,
      chart: {
        type: intent.chartType,
        title: `Sales Rep Performance${scope}`,
        xKey: "rep",
        valueFormat: "inr",
        series: [
          { key: "billed", label: "Net Billed (₹)", color: "#0f766e" },
          { key: "collected", label: "Collected (₹)", color: "#0284c7" },
        ],
        data: list.map((r) => ({
          rep: r.rep,
          billed: Math.round(r.billed),
          collected: Math.round(r.collected),
        })),
      },
      table: {
        columns: [
          { key: "rep", label: "Sales Rep", align: "left", format: "text" },
          { key: "cases", label: "Cases", align: "right", format: "number" },
          { key: "units", label: "Units", align: "right", format: "number" },
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "collected", label: "Collected", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
          { key: "efficiency", label: "Efficiency %", align: "right", format: "percent" },
        ],
        rows: list.map((r) => ({
          rep: r.rep,
          cases: r.cases,
          units: r.units,
          billed: Math.round(r.billed),
          collected: Math.round(r.collected),
          due: Math.round(r.due),
          efficiency: Number((r.billed > 0 ? (r.collected / r.billed) * 100 : 0).toFixed(1)),
        })),
      },
      followUps: intent.followUps ?? [
        "Top 10 institutes by pending dues",
        "Month-on-month billed vs collected graph for April to October 2026",
      ],
      engine,
    };
  }

  // 7. PAYMENT MODE SPLIT
  if (intent.groupBy === "payment_mode") {
    const modeMap = new Map<string, { mode: string; count: number; billed: number; collected: number; due: number }>();
    for (const inv of filtered) {
      if (!modeMap.has(inv.payment_mode)) {
        modeMap.set(inv.payment_mode, { mode: inv.payment_mode, count: 0, billed: 0, collected: 0, due: 0 });
      }
      const m = modeMap.get(inv.payment_mode)!;
      m.count += 1;
      m.billed += inv.net_total;
      m.collected += inv.paid_amount;
      m.due += inv.pending_due;
    }
    const list = Array.from(modeMap.values()).sort((a, b) => b.billed - a.billed);
    return {
      answer: `Breakdown across ${list.length} payment modes${scope}: ${formatINR(totals.collected)} collected and ${formatINR(totals.due)} pending.`,
      kpis: baseKpis,
      chart: {
        type: intent.chartType,
        title: `Billing & Collections by Payment Mode${scope}`,
        xKey: "mode",
        valueFormat: "inr",
        series: [{ key: "billed", label: "Invoice Value (₹)", color: "#0f766e" }],
        data: list.map((m) => ({
          mode: m.mode,
          billed: Math.round(m.billed),
          collected: Math.round(m.collected),
          due: Math.round(m.due),
        })),
      },
      table: {
        columns: [
          { key: "mode", label: "Payment Mode", align: "left", format: "text" },
          { key: "count", label: "Invoices", align: "right", format: "number" },
          { key: "billed", label: "Net Billed", align: "right", format: "inr" },
          { key: "collected", label: "Collected", align: "right", format: "inr" },
          { key: "due", label: "Pending Due", align: "right", format: "inr" },
        ],
        rows: list.map((m) => ({
          mode: m.mode,
          count: m.count,
          billed: Math.round(m.billed),
          collected: Math.round(m.collected),
          due: Math.round(m.due),
        })),
      },
      followUps: intent.followUps ?? [
        "Top 10 institutes by pending dues",
        "Show receivables ageing analysis",
      ],
      engine,
    };
  }

  // 8. RECEIVABLES AGEING
  const refDate = "2026-12-10";
  const buckets = [
    { bucket: "0–30 Days", count: 0, due: 0 },
    { bucket: "31–60 Days", count: 0, due: 0 },
    { bucket: "61–90 Days", count: 0, due: 0 },
    { bucket: "90+ Days", count: 0, due: 0 },
  ];
  for (const inv of filtered) {
    if (inv.pending_due <= 0) continue;
    const age = daysBetween(inv.invoice_date, refDate);
    const idx = age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
    buckets[idx].count += 1;
    buckets[idx].due += inv.pending_due;
  }

  return {
    answer: `Total pending receivables${scope} stand at ${formatINR(totals.due)} across ${buckets.reduce((s, b) => s + b.count, 0)} open invoices, with ${formatINR(buckets[3].due)} overdue beyond 90 days.`,
    kpis: baseKpis,
    chart: {
      type: intent.chartType,
      title: `Receivables Ageing Breakdown${scope}`,
      xKey: "bucket",
      valueFormat: "inr",
      series: [{ key: "due", label: "Pending Due (₹)", color: "#e11d48" }],
      data: buckets.map((b) => ({ bucket: b.bucket, due: Math.round(b.due), invoices: b.count })),
    },
    table: {
      columns: [
        { key: "bucket", label: "Ageing Bucket", align: "left", format: "text" },
        { key: "count", label: "Open Invoices", align: "right", format: "number" },
        { key: "due", label: "Pending Due", align: "right", format: "inr" },
      ],
      rows: buckets.map((b) => ({ bucket: b.bucket, count: b.count, due: Math.round(b.due) })),
    },
    followUps: intent.followUps ?? [
      "Top 10 institutes by pending dues",
      "Show division-wise revenue split as a pie chart",
    ],
    engine,
  };
}

export async function interpretQuestionWithGemini(
  question: string,
  history: { role: string; text: string }[],
  invoices: InvoiceRecord[],
  configItems: ConfigItem[],
  tallyLedgers: TallyDebtorLedger[] = [],
  distributorDirectory: DistributorDirectoryEntry[] = []
): Promise<AnalyticsIntent | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const catalog = {
    divisions: DIVISIONS,
    months: FY_MONTHS.map((m) => `${m.monthKey} (${m.financialMonth})`),
    caseTypes: Array.from(new Set(configItems.filter((c) => c.category === "case_type").map((c) => c.name))),
    institutes: Array.from(
      new Set([
        ...invoices.map((i) => i.institute_name),
        ...distributorDirectory.map((d) => d.party_name),
      ])
    ),
    doctors: Array.from(new Set(invoices.map((i) => i.doctor_name))),
    manufacturers: Array.from(new Set(invoices.flatMap((i) => i.items.map((it) => it.manufacturer)))),
    tallyZones: Array.from(new Set(tallyLedgers.map((t) => t.zone_group))),
    tallyPartiesCount: tallyLedgers.length,
    distributorDirectoryCount: distributorDirectory.length,
  };

  const systemPrompt = `You are an intent router for EMSURG CRM (medical surgical sales in India, FY 2026-27, plus Distributor Books Unified Ledgers, Doctor Payouts, and Tally Debtors & Reconciliation).
Convert the user's analytics question into a strict JSON object matching this schema (NO prose, ONLY valid JSON):
{
  "groupBy": "division" | "month" | "institute" | "doctor" | "case_type" | "product" | "manufacturer" | "sales_rep" | "payment_mode" | "ageing" | "tally_zone" | "tally_party" | "tally_reconciliation" | "unified_ledger",
  "metric": "revenue" | "collection" | "pending_due" | "units" | "cases" | "efficiency" | "doctor_payout",
  "chartType": "pie" | "donut" | "bar" | "stacked_bar" | "line",
  "division": "ALL" | "Arthroscopy" | "Bonesurg" | "NPWT" | "Dialysis" | "MDL" | "Spine" | "Others",
  "fromMonth": "YYYY-MM or null",
  "toMonth": "YYYY-MM or null",
  "caseTypes": ["exact match from catalog.caseTypes"] or null,
  "institutes": ["exact match from catalog.institutes"] or null,
  "doctors": ["exact match from catalog.doctors"] or null,
  "manufacturers": ["exact match from catalog.manufacturers"] or null,
  "onlyDue": boolean,
  "limit": number or null,
  "followUps": ["2-3 concise suggested follow-up questions"]
}
Use tally_zone for Tally zone/group questions, tally_party for Tally party/debtor rankings, tally_reconciliation for Tally vs Daily Sales mismatches/variances, and unified_ledger for Unified Party Ledgers / Distributor Books (Opening Balance + CRM Sales - Receipts).
Use metric "doctor_payout" when asked about doctor payouts / commissions.
Available catalog: ${JSON.stringify(catalog)}`;

  const recentHistory = history
    .slice(-4)
    .map((h) => `${h.role}: ${h.text}`)
    .join("\n");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `${systemPrompt}\n\nRecent conversation:\n${recentHistory || "(none)"}\n\nQuestion: ${question}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) return null;
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as Partial<AnalyticsIntent>;
    if (!parsed.groupBy || !parsed.metric || !parsed.chartType) return null;

    return {
      groupBy: parsed.groupBy,
      metric: parsed.metric,
      chartType: parsed.chartType,
      division: parsed.division || "ALL",
      fromMonth: parsed.fromMonth || undefined,
      toMonth: parsed.toMonth || undefined,
      caseTypes: Array.isArray(parsed.caseTypes) && parsed.caseTypes.length ? parsed.caseTypes : undefined,
      institutes: Array.isArray(parsed.institutes) && parsed.institutes.length ? parsed.institutes : undefined,
      doctors: Array.isArray(parsed.doctors) && parsed.doctors.length ? parsed.doctors : undefined,
      manufacturers:
        Array.isArray(parsed.manufacturers) && parsed.manufacturers.length ? parsed.manufacturers : undefined,
      onlyDue: Boolean(parsed.onlyDue),
      limit: parsed.limit ?? undefined,
      followUps: Array.isArray(parsed.followUps) ? parsed.followUps.slice(0, 3) : undefined,
    };
  } catch {
    return null;
  }
}

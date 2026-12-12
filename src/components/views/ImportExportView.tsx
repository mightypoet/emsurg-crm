"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  computeDoctorAnalytics,
  computeExecutiveSummary,
  computeInstituteAnalytics,
} from "@/lib/analytics";
import {
  deriveFinancialMonth,
  DIVISIONS,
  downloadCSV,
  formatINR,
  PAYMENT_MODES,
} from "@/lib/format";
import {
  ALL_MONTHLY_TABS_VALUE,
  autoDetectColumnMap,
  CrmFieldKey,
  ExtractedInvoice,
  ExtractedItem,
  extractGroupedInvoicesFromSheet,
  extractWorkbookAllMonthlyTabs,
  FIELD_DEFS,
  isMonthlySheetName,
  parseSheetWithAutoHeader,
  TabExtractionSummary,
} from "@/lib/rawSheetExtractor";
import {
  buildConfigResolver,
  ConfigAliasRecord,
  ConfigResolver,
  findFuzzyCandidates,
  inferDivisionFromItems,
  ResolverCategory,
  resolveNameWithConfig,
  TypoSuggestion,
} from "@/lib/normalize";
import { ConfigItem, DivisionName, InvoiceRecord, PartyNameMapping, PaymentMode } from "@/lib/types";
import { TallyUploaderLane } from "../TallyUploaderLane";

interface ImportExportViewProps {
  invoices: InvoiceRecord[];
  configItems?: ConfigItem[];
  partyMappings?: PartyNameMapping[];
  configAliases?: ConfigAliasRecord[];
  initialLane?: "sales" | "tally";
  onImportDone: () => Promise<void>;
  onOpenInstituteLedger: (instituteId: string) => void;
  onNavigateTallyTab?: () => void;
  onSeedSampleData?: () => Promise<void>;
  seeding?: boolean;
}

function applyResolverToExtracted(
  list: ExtractedInvoice[],
  resolver: ConfigResolver
): { invoices: ExtractedInvoice[]; autoNormalizedCount: number } {
  let count = 0;
  const normalized = list.map((inv) => {
    const instRes = resolveNameWithConfig("institute", inv.institute_name, resolver);
    if (instRes.autoNormalized) count++;
    const docRes = resolveNameWithConfig("doctor", inv.doctor_name, resolver);
    if (docRes.autoNormalized) count++;
    const caseRes = resolveNameWithConfig("case_type", inv.case_type, resolver);
    if (caseRes.autoNormalized) count++;

    const nextItems = inv.items.map((it) => {
      const mfrRes = resolveNameWithConfig("manufacturer", it.manufacturer, resolver);
      if (mfrRes.autoNormalized) count++;
      return mfrRes.value !== it.manufacturer ? { ...it, manufacturer: mfrRes.value } : it;
    });

    const nextDivision = inferDivisionFromItems(nextItems, {
      caseType: caseRes.value,
      fallback: inv.division,
    });

    return {
      ...inv,
      institute_name: instRes.value,
      doctor_name: docRes.value,
      case_type: caseRes.value,
      division: nextDivision,
      items: nextItems,
    };
  });

  return { invoices: normalized, autoNormalizedCount: count };
}

export function ImportExportView({
  invoices,
  configItems = [],
  partyMappings = [],
  configAliases = [],
  initialLane = "sales",
  onImportDone,
  onOpenInstituteLedger,
  onNavigateTallyTab,
  onSeedSampleData,
  seeding = false,
}: ImportExportViewProps) {
  const [lane, setLane] = useState<"sales" | "tally">(initialLane);
  useEffect(() => {
    setLane(initialLane);
  }, [initialLane]);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [defaultDivision, setDefaultDivision] = useState<DivisionName>("Arthroscopy");
  const [duplicateMode, setDuplicateMode] = useState<"skip" | "update">("skip");
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawSheetRows, setRawSheetRows] = useState<Record<string, unknown>[]>([]);
  const [columnMap, setColumnMap] = useState<Record<CrmFieldKey, string>>({} as Record<CrmFieldKey, string>);
  const [tabSummaries, setTabSummaries] = useState<TabExtractionSummary[]>([]);
  const [extractedInvoices, setExtractedInvoices] = useState<ExtractedInvoice[]>([]);
  const [expandedPreviewIds, setExpandedPreviewIds] = useState<Set<string>>(new Set());
  const [autoNormalizedCount, setAutoNormalizedCount] = useState(0);
  const [localAliases, setLocalAliases] = useState<ConfigAliasRecord[]>(configAliases);
  const [dismissedTypoIds, setDismissedTypoIds] = useState<Set<string>>(new Set());
  const [selectedMergeTargets, setSelectedMergeTargets] = useState<Record<string, string>>({});
  const [savingAliasId, setSavingAliasId] = useState<string | null>(null);

  useEffect(() => {
    setLocalAliases(configAliases);
  }, [configAliases]);

  const mergedAliases = useMemo(() => {
    const out: ConfigAliasRecord[] = [...localAliases];
    const seen = new Set(
      out.map((a) => `${a.category}::${a.raw_name.trim().toLowerCase()}`)
    );
    for (const m of partyMappings) {
      if (!m.tally_party_name || !m.crm_institute_name || m.tally_party_name.includes("::")) continue;
      const k = `institute::${m.tally_party_name.trim().toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({
          category: "institute",
          raw_name: m.tally_party_name,
          canonical_name: m.crm_institute_name,
        });
      }
    }
    return out;
  }, [localAliases, partyMappings]);

  const resolver = useMemo(
    () => buildConfigResolver(configItems, mergedAliases),
    [configItems, mergedAliases]
  );

  const resolverRef = React.useRef(resolver);
  resolverRef.current = resolver;

  const [importing, setImporting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [importResult, setImportResult] = useState<{
    importedInvoices: number;
    updatedInvoices: number;
    importedItems: number;
    skippedDuplicates: number;
    createdConfigs: { category: string; name: string }[];
    errors: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedInstId, setSelectedInstId] = useState<string>("");

  const institutes = useMemo(() => computeInstituteAnalytics(invoices), [invoices]);

  const existingInvNoSet = useMemo(
    () => new Set(invoices.map((i) => i.invoice_no.trim().toLowerCase())),
    [invoices]
  );

  const typoSuggestions = useMemo<TypoSuggestion[]>(() => {
    if (extractedInvoices.length === 0) return [];
    const seen = new Map<
      string,
      { category: ResolverCategory; rawValue: string; occurrences: number }
    >();

    const recordValue = (category: ResolverCategory, raw: string) => {
      const clean = raw.trim().replace(/\s+/g, " ");
      if (!clean) return;
      const res = resolveNameWithConfig(category, clean, resolver);
      if (res.matched) return;
      const id = `${category}::${clean.toLowerCase()}`;
      if (dismissedTypoIds.has(id)) return;
      const prev = seen.get(id);
      if (prev) {
        prev.occurrences += 1;
      } else {
        seen.set(id, { category, rawValue: clean, occurrences: 1 });
      }
    };

    for (const inv of extractedInvoices) {
      recordValue("institute", inv.institute_name);
      recordValue("doctor", inv.doctor_name);
      recordValue("case_type", inv.case_type);
      for (const it of inv.items) {
        recordValue("manufacturer", it.manufacturer);
      }
    }

    const suggestions: TypoSuggestion[] = [];
    for (const [id, entry] of seen.entries()) {
      const matches = findFuzzyCandidates(entry.category, entry.rawValue, resolver, 0.72);
      if (matches.length === 0) continue;
      suggestions.push({
        id,
        category: entry.category,
        rawValue: entry.rawValue,
        suggestedTarget: matches[0].target,
        alternatives: matches.map((m) => m.target),
        score: matches[0].score,
        occurrences: entry.occurrences,
      });
    }

    return suggestions.sort((a, b) => b.score - a.score || b.occurrences - a.occurrences);
  }, [extractedInvoices, resolver, dismissedTypoIds]);

  const applyAliasesToStateAndSave = async (
    merges: { id: string; category: ResolverCategory; raw_name: string; canonical_name: string }[]
  ) => {
    if (merges.length === 0) return;
    setSavingAliasId(merges.length === 1 ? merges[0].id : "__ALL__");
    setError(null);
    try {
      const mergeMap = new Map<string, string>();
      for (const m of merges) {
        mergeMap.set(`${m.category}::${m.raw_name.trim().toLowerCase()}`, m.canonical_name);
      }

      // 1. Update preview invoices immediately
      setExtractedInvoices((prev) =>
        prev.map((inv) => {
          const instKey = `institute::${inv.institute_name.trim().toLowerCase()}`;
          const docKey = `doctor::${inv.doctor_name.trim().toLowerCase()}`;
          const caseKey = `case_type::${inv.case_type.trim().toLowerCase()}`;
          const nextInst = mergeMap.get(instKey) ?? inv.institute_name;
          const nextDoc = mergeMap.get(docKey) ?? inv.doctor_name;
          const nextCase = mergeMap.get(caseKey) ?? inv.case_type;
          const nextItems = inv.items.map((it) => {
            const mfrKey = `manufacturer::${it.manufacturer.trim().toLowerCase()}`;
            const nextMfr = mergeMap.get(mfrKey) ?? it.manufacturer;
            return nextMfr !== it.manufacturer ? { ...it, manufacturer: nextMfr } : it;
          });
          const nextDivision = inferDivisionFromItems(nextItems, {
            caseType: nextCase,
            fallback: inv.division,
          });
          return {
            ...inv,
            institute_name: nextInst,
            doctor_name: nextDoc,
            case_type: nextCase,
            division: nextDivision,
            items: nextItems,
          };
        })
      );

      // 2. Update local alias state immediately so suggestion disappears right away
      setLocalAliases((prev) => {
        const next = [...prev];
        for (const m of merges) {
          next.push({
            category: m.category,
            raw_name: m.raw_name,
            canonical_name: m.canonical_name,
          });
        }
        return next;
      });

      // 3. Persist in Supabase (party_name_mappings) for all future uploads
      const res = await fetch("/api/config/aliases", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aliases: merges.map((m) => ({
            category: m.category,
            raw_name: m.raw_name,
            canonical_name: m.canonical_name,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save spelling alias");
      if (Array.isArray(data.aliases)) {
        setLocalAliases(data.aliases);
      }
      await onImportDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save alias mapping");
    } finally {
      setSavingAliasId(null);
    }
  };

  const handleDismissTypoAsNew = (id: string) => {
    setDismissedTypoIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  // Extract raw headers / rows when workbook or selectedSheet changes
  useEffect(() => {
    if (!workbook || !selectedSheet) {
      setRawHeaders([]);
      setRawSheetRows([]);
      setTabSummaries([]);
      setExtractedInvoices([]);
      return;
    }

    if (selectedSheet === ALL_MONTHLY_TABS_VALUE) {
      setShowColumnMapper(false);
      setRawHeaders([]);
      setRawSheetRows([]);
      const { invoices: allInvoices, tabSummaries: summaries } = extractWorkbookAllMonthlyTabs(
        workbook,
        defaultDivision
      );
      const resolved = applyResolverToExtracted(allInvoices, resolverRef.current);
      setTabSummaries(summaries);
      setExtractedInvoices(resolved.invoices);
      setAutoNormalizedCount(resolved.autoNormalizedCount);
      setDismissedTypoIds(new Set());
      setSelectedMergeTargets({});
      return;
    }

    const sheet = workbook.Sheets[selectedSheet];
    if (!sheet) return;
    const { headers, rows } = parseSheetWithAutoHeader(sheet);
    setRawHeaders(headers);
    setRawSheetRows(rows);
    setColumnMap(autoDetectColumnMap(headers));
  }, [workbook, selectedSheet, defaultDivision]);

  // Single-sheet extraction when mapping or rows change
  useEffect(() => {
    if (!workbook || !selectedSheet || selectedSheet === ALL_MONTHLY_TABS_VALUE) return;
    if (rawSheetRows.length === 0) {
      setExtractedInvoices([]);
      setTabSummaries([
        {
          tabName: selectedSheet,
          isMonthly: isMonthlySheetName(selectedSheet),
          invoiceCount: 0,
          itemCount: 0,
          status: "empty",
        },
      ]);
      return;
    }

    const grouped = extractGroupedInvoicesFromSheet(
      rawSheetRows,
      columnMap,
      defaultDivision,
      selectedSheet
    );
    const resolved = applyResolverToExtracted(grouped, resolverRef.current);
    setExtractedInvoices(resolved.invoices);
    setAutoNormalizedCount(resolved.autoNormalizedCount);
    setDismissedTypoIds(new Set());
    setSelectedMergeTargets({});
    setTabSummaries([
      {
        tabName: selectedSheet,
        isMonthly: isMonthlySheetName(selectedSheet),
        invoiceCount: resolved.invoices.length,
        itemCount: resolved.invoices.reduce((s, inv) => s + inv.items.length, 0),
        status: resolved.invoices.length > 0 ? "extracted" : "empty",
      },
    ]);
  }, [workbook, selectedSheet, rawSheetRows, columnMap, defaultDivision]);

  const previewStats = useMemo(() => {
    let totalItems = 0;
    let totalBilled = 0;
    let totalPaid = 0;
    let totalDue = 0;
    let duplicateCount = 0;

    for (const inv of extractedInvoices) {
      totalItems += inv.items.length;
      const base = inv.items.reduce((s, it) => s + Number(it.amount || 0), 0);
      const net = Math.max(0, base - Number(inv.cr_note || 0));
      const paid = Math.min(net, Math.max(0, Number(inv.paid_amount || 0)));
      const due = Math.max(0, net - paid);
      totalBilled += net;
      totalPaid += paid;
      totalDue += due;
      if (existingInvNoSet.has(inv.invoice_no.trim().toLowerCase())) {
        duplicateCount++;
      }
    }

    return {
      invoicesCount: extractedInvoices.length,
      totalItems,
      totalBilled,
      totalPaid,
      totalDue,
      duplicateCount,
      newCount: extractedInvoices.length - duplicateCount,
    };
  }, [extractedInvoices, existingInvNoSet]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setImportResult(null);
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);

      const monthlyTabs = wb.SheetNames.filter(isMonthlySheetName);
      if (wb.SheetNames.length > 1 && monthlyTabs.length > 0) {
        setSelectedSheet(ALL_MONTHLY_TABS_VALUE);
      } else {
        setSelectedSheet(wb.SheetNames[0] ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse Excel/CSV file");
    }
  };

  const handleDownloadTemplate = () => {
    const templateRows = [
      {
        Date: "2026-10-14",
        "Invoice No": "EMS/00001/26-27",
        Institute: "Amri Dhakuria",
        "Dr Name": "Dr. S. Pal",
        "Case Type": "REGENETEN",
        PERSON: "Rahul Sen",
        Product: "Regeneten Bioinductive Implant Kit",
        Manufacturer: "Smith & Nephew",
        QTY: 1,
        Amount: 112000,
        "Cr Note": 0,
        "Total Amount": 158000,
        PAID: 158000,
        DUE: 0,
        Mode: "NEFT",
      },
      {
        Date: "",
        "Invoice No": "",
        Institute: "",
        "Dr Name": "",
        "Case Type": "",
        PERSON: "",
        Product: "Healicoil Regenesorb 4.5mm",
        Manufacturer: "Smith & Nephew",
        QTY: 2,
        Amount: 46000,
        "Cr Note": 0,
        "Total Amount": "",
        PAID: "",
        DUE: "",
        Mode: "",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Oct 26");
    XLSX.writeFile(wb, "NEW_DAILY_SALE_EMSURG_Template.xlsx");
  };

  const updatePreviewInvoice = (id: string, patch: Partial<ExtractedInvoice>) => {
    setExtractedInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== id) return inv;
        const next = { ...inv, ...patch };
        if (patch.invoice_date) {
          next.financial_month = deriveFinancialMonth(patch.invoice_date).financialMonth;
        }
        return next;
      })
    );
  };

  const updatePreviewItem = (invId: string, itemId: string, patch: Partial<ExtractedItem>) => {
    setExtractedInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invId
          ? {
              ...inv,
              items: inv.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
            }
          : inv
      )
    );
  };

  const removePreviewInvoice = (id: string) => {
    setExtractedInvoices((prev) => prev.filter((inv) => inv.id !== id));
  };

  const toggleExpandPreview = (id: string) => {
    setExpandedPreviewIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCommitImport = async () => {
    if (extractedInvoices.length === 0) return;
    setImporting(true);
    setError(null);
    setImportResult(null);

    const BATCH_SIZE = 40;
    const payload = extractedInvoices.map((inv) => ({
      invoice_no: inv.invoice_no,
      invoice_date: inv.invoice_date,
      division: inv.division,
      institute_name: inv.institute_name,
      doctor_name: inv.doctor_name,
      case_type: inv.case_type,
      sales_rep: inv.sales_rep,
      cr_note: Number(inv.cr_note || 0),
      paid_amount: Number(inv.paid_amount || 0),
      payment_mode: inv.payment_mode,
      payment_date: inv.payment_date,
      doctor_payout: Number(inv.doctor_payout || 0),
      doctor_payout_status: inv.doctor_payout_status,
      items: inv.items.map((it) => ({
        product_name: it.product_name,
        manufacturer: it.manufacturer,
        qty: Number(it.qty || 1),
        amount: Number(it.amount || 0),
      })),
    }));

    const totalBatches = Math.ceil(payload.length / BATCH_SIZE);
    const aggregated = {
      importedInvoices: 0,
      updatedInvoices: 0,
      importedItems: 0,
      skippedDuplicates: 0,
      createdConfigs: [] as { category: string; name: string }[],
      errors: [] as string[],
    };

    try {
      for (let b = 0; b < totalBatches; b++) {
        setBatchProgress({ current: b + 1, total: totalBatches });
        const slice = payload.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);

        const res = await fetch("/api/import", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            groupedInvoices: slice,
            autoCreateMissingConfig: true,
            duplicateMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(`Batch ${b + 1} of ${totalBatches} failed: ${data.error || res.statusText}`);
        }

        aggregated.importedInvoices += Number(data.importedInvoices || 0);
        aggregated.updatedInvoices += Number(data.updatedInvoices || 0);
        aggregated.importedItems += Number(data.importedItems || 0);
        aggregated.skippedDuplicates += Number(data.skippedDuplicates || 0);
        if (Array.isArray(data.createdConfigs)) {
          aggregated.createdConfigs.push(...data.createdConfigs);
        }
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          aggregated.errors.push(...data.errors);
        }
      }

      setImportResult(aggregated);
      await onImportDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
      if (aggregated.importedInvoices > 0 || aggregated.updatedInvoices > 0) {
        setImportResult(aggregated);
        await onImportDone();
      }
    } finally {
      setImporting(false);
      setBatchProgress(null);
    }
  };

  const handleExportFullExcel = () => {
    const flatRows: Record<string, string | number>[] = [];
    for (const inv of invoices) {
      inv.items.forEach((it, idx) => {
        flatRows.push({
          Date: inv.invoice_date,
          "Invoice No": inv.invoice_no,
          "Financial Month": inv.financial_month,
          Division: inv.division,
          Institute: inv.institute_name,
          Doctor: inv.doctor_name,
          "Case Type": inv.case_type_name,
          "Sales Rep": inv.sales_rep_name,
          Product: it.product_name || "",
          Manufacturer: it.manufacturer || "",
          QTY: it.qty,
          "Line Amount": it.amount,
          "Invoice Base Total": idx === 0 ? inv.base_amount : "",
          "Cr Note": idx === 0 ? inv.cr_note : "",
          "Net Total": idx === 0 ? inv.net_total : "",
          "Paid Amount": idx === 0 ? inv.paid_amount : "",
          "Pending Due": idx === 0 ? inv.pending_due : "",
          "Payment Mode": idx === 0 ? inv.payment_mode : "",
        });
      });
    }
    const ws = XLSX.utils.json_to_sheet(flatRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "EMSURG_FY26_27");
    XLSX.writeFile(wb, "EMSURG_CRM_Full_Register_FY26-27.xlsx");
  };

  const handleExportExecSummary = () => {
    const summary = computeExecutiveSummary(invoices);
    downloadCSV(
      "EMSURG_Executive_Summary.csv",
      ["Month", "Cases", "Units", "Billed", "Collected", "Due", "Efficiency %"],
      summary.monthly.map((m) => [
        m.financialMonth,
        m.invoiceCount,
        m.unitsSold,
        m.billed,
        m.collected,
        m.due,
        m.efficiency.toFixed(1),
      ])
    );
  };

  const handleExportDoctors = () => {
    const docs = computeDoctorAnalytics(invoices);
    downloadCSV(
      "EMSURG_Top20_Doctors.csv",
      ["Rank", "Doctor", "Top Case", "Cases", "Units", "Billed", "Collected", "Due"],
      docs.map((d, i) => [
        i + 1,
        d.doctorName,
        d.topCaseType,
        d.casesCount,
        d.unitsSold,
        d.billed,
        d.collected,
        d.due,
      ])
    );
  };

  const hasMultiTabs = sheetNames.length > 1;
  const extractedTabs = tabSummaries.filter((t) => t.status === "extracted");
  const skippedTabs = tabSummaries.filter((t) => t.status !== "extracted");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-teal-600" />
            Upload Daily Raw Sheet & Export Center
          </h1>
          <p className="text-sm text-slate-500">
            Smart extractor for daily sales sheets (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">NEW DAILY SALE - EMSURG.xlsx</code>) with multi-tab detection, continuation grouping & idempotent Supabase sync
          </p>
        </div>

        {onSeedSampleData && (
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedSampleData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
          >
            <Database className="w-4 h-4 text-teal-600" />
            {seeding ? "Seeding Supabase..." : "Seed Sample Data"}
          </button>
        )}
      </div>

      {/* 2-Lane Uploader Switcher */}
      <div className="flex flex-col sm:inline-flex sm:flex-row bg-white border border-slate-200 rounded-xl p-1 shadow-2xs gap-1 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setLane("sales")}
          className={`min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            lane === "sales" ? "bg-teal-600 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Lane A: Daily Sales Raw Sheet (.xlsx / .csv)
        </button>
        <button
          type="button"
          onClick={() => setLane("tally")}
          className={`min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            lane === "tally" ? "bg-sky-600 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Lane B: Tally Debtors Excel (Opening / Debit / Credit / Closing)
        </button>
      </div>

      {lane === "tally" && (
        <TallyUploaderLane
          invoices={invoices}
          configItems={configItems}
          partyMappings={partyMappings}
          onImportDone={onImportDone}
          onNavigateTallyTab={onNavigateTallyTab}
        />
      )}

      {/* Lane A: Daily Raw Sheet Uploader & Smart Extractor */}
      {lane === "sales" && (
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="w-5 h-5 text-teal-600" />
              Upload Daily Raw Sheet (.xlsx, .xls, .csv)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-processes all monthly tabs at once (Apr 26 – Nov 26, etc.) and appends blank-Invoice-No continuation rows directly onto their parent surgical invoice.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-teal-600" /> Sample Raw Sheet Template
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Raw Daily Sales File (.xlsx / .xls / .csv)
            </label>
            <label className="flex items-center justify-center gap-2.5 h-24 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-500 bg-slate-50/70 hover:bg-teal-50/30 transition-colors cursor-pointer px-4 text-center">
              <Upload className="w-5 h-5 text-teal-600 shrink-0" />
              <div className="text-left">
                <div className="text-xs font-semibold text-slate-800">
                  {fileName ? `Loaded: ${fileName}` : "Click to upload NEW DAILY SALE - EMSURG.xlsx or monthly CSV"}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  All monthly tabs auto-detected • Review & edit extracted invoices before committing
                </div>
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="md:col-span-4 space-y-2">
            {sheetNames.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Excel Sheet Tab</label>
                <select
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  {hasMultiTabs && (
                    <option value={ALL_MONTHLY_TABS_VALUE}>
                      All Monthly Tabs (Auto-Detect Apr–Nov / All Months)
                    </option>
                  )}
                  {sheetNames.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fallback Division
              </label>
              <select
                value={defaultDivision}
                onChange={(e) => setDefaultDivision(e.target.value as DivisionName)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                {DIVISIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-3 space-y-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              If Invoice No Already Exists in Supabase
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setDuplicateMode("skip")}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  duplicateMode === "skip"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Skip Duplicates
              </button>
              <button
                type="button"
                onClick={() => setDuplicateMode("update")}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  duplicateMode === "update"
                    ? "bg-teal-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Update Existing
              </button>
            </div>
          </div>
        </div>

        {/* Per-Month Tab Summary Badges */}
        {tabSummaries.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-700">
                Workbook Tab Extraction Summary ({extractedTabs.length} active month{extractedTabs.length === 1 ? "" : "s"} extracted)
              </div>
              {skippedTabs.length > 0 && (
                <div className="text-[11px] text-slate-500">
                  Skipped {skippedTabs.length} empty/scratch tab{skippedTabs.length === 1 ? "" : "s"}:{" "}
                  {skippedTabs.map((t) => t.tabName).join(", ")}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {extractedTabs.map((t) => (
                <button
                  key={t.tabName}
                  type="button"
                  onClick={() => setSelectedSheet(t.tabName)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-teal-200 hover:border-teal-500 text-xs font-semibold text-slate-800 shadow-2xs cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-teal-600" />
                  <span>{t.tabName}:</span>
                  <span className="text-teal-700 font-bold tabular-nums">{t.invoiceCount} inv</span>
                  <span className="text-slate-400 text-[11px] tabular-nums">({t.itemCount} items)</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Single-Tab Column Mapper Drawer */}
        {selectedSheet !== ALL_MONTHLY_TABS_VALUE && rawHeaders.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600" />
                Smart Column Mapping ({Object.values(columnMap).filter(Boolean).length} of {FIELD_DEFS.length} columns auto-matched)
              </div>
              <button
                type="button"
                onClick={() => setShowColumnMapper((s) => !s)}
                className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
              >
                {showColumnMapper ? "Hide Mapping" : "Customize Column Mapping"}
              </button>
            </div>

            {showColumnMapper && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-3 pt-3 border-t border-slate-200">
                {FIELD_DEFS.map((def) => (
                  <div key={def.key}>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {def.label}
                    </label>
                    <select
                      value={columnMap[def.key] || ""}
                      onChange={(e) =>
                        setColumnMap((prev) => ({ ...prev, [def.key]: e.target.value }))
                      }
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[11px]"
                    >
                      <option value="">(Not mapped)</option>
                      {rawHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {importResult && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Committed to Supabase CRM!
            </div>
            <div>
              Created <strong>{importResult.importedInvoices}</strong> new invoices
              {importResult.updatedInvoices > 0 && (
                <>, updated <strong>{importResult.updatedInvoices}</strong> existing invoices</>
              )}
              , synced <strong>{importResult.importedItems}</strong> product line items.
              {importResult.skippedDuplicates > 0 &&
                ` Skipped ${importResult.skippedDuplicates} existing invoice numbers.`}
            </div>
            {importResult.createdConfigs.length > 0 && (
              <div className="text-emerald-800">
                Auto-registered {importResult.createdConfigs.length} new master config entries into{" "}
                <code className="bg-emerald-100 px-1 rounded">config_items</code>.
              </div>
            )}
            {importResult.errors.length > 0 && (
              <div className="text-rose-700 mt-1">Warnings: {importResult.errors.join("; ")}</div>
            )}
          </div>
        )}

        {/* Interactive Summary Bar + Editable Grouped Invoices Preview */}
        {extractedInvoices.length > 0 && (
          <div className="space-y-4">
            {/* Summary Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 bg-slate-900 text-white p-3.5 rounded-xl">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Invoices Detected</div>
                <div className="text-base font-bold tabular-nums">{previewStats.invoicesCount}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Line Items</div>
                <div className="text-base font-bold tabular-nums">{previewStats.totalItems}</div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Total Billed</div>
                <div title={formatINR(previewStats.totalBilled)} className="text-base font-bold text-teal-300 tabular-nums truncate">
                  {formatINR(previewStats.totalBilled)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Total Paid</div>
                <div title={formatINR(previewStats.totalPaid)} className="text-base font-bold text-emerald-300 tabular-nums truncate">
                  {formatINR(previewStats.totalPaid)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">Total Due</div>
                <div title={formatINR(previewStats.totalDue)} className="text-base font-bold text-rose-300 tabular-nums truncate">
                  {formatINR(previewStats.totalDue)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                  {duplicateMode === "skip" ? "Duplicates to Skip" : "Existing to Update"}
                </div>
                <div className="text-base font-bold text-amber-300 tabular-nums truncate">
                  {previewStats.duplicateCount}{" "}
                  <span className="text-[11px] font-normal text-slate-300">
                    ({previewStats.newCount} new)
                  </span>
                </div>
              </div>
            </div>

            {autoNormalizedCount > 0 && (
              <div className="px-3.5 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <span>
                  Smart Spelling Resolver auto-matched <strong>{autoNormalizedCount}</strong> case/spacing/dot &amp; saved alias variations against Master Config Lists.
                </span>
              </div>
            )}

            {/* Possible Typos Detected Review Card */}
            {typoSuggestions.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      Possible Typos Detected ({typoSuggestions.length})
                    </h3>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Merge spelling typos into existing standardized names before committing—approved fixes save permanently as aliases for future uploads.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingAliasId !== null}
                    onClick={() =>
                      applyAliasesToStateAndSave(
                        typoSuggestions.map((t) => ({
                          id: t.id,
                          category: t.category,
                          raw_name: t.rawValue,
                          canonical_name: selectedMergeTargets[t.id] || t.suggestedTarget,
                        }))
                      )
                    }
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold shadow-2xs cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingAliasId === "__ALL__"
                      ? "Saving All..."
                      : `Approve All Merges (${typoSuggestions.length})`}
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {typoSuggestions.map((t) => {
                    const chosenTarget = selectedMergeTargets[t.id] || t.suggestedTarget;
                    const catLabel =
                      t.category === "institute"
                        ? "Institute"
                        : t.category === "doctor"
                        ? "Doctor"
                        : t.category === "manufacturer"
                        ? "Manufacturer"
                        : "Case Type";
                    const allCatChoices = Array.from(
                      new Set([...t.alternatives, ...resolver.candidates[t.category]])
                    );

                    return (
                      <div
                        key={t.id}
                        className="bg-white rounded-lg border border-amber-200 px-3 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px] uppercase shrink-0">
                            {catLabel}
                          </span>
                          <span className="font-bold text-rose-700 line-through decoration-rose-300">
                            &ldquo;{t.rawValue}&rdquo;
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({t.occurrences}× • {Math.round(t.score * 100)}% match)
                          </span>
                          <span className="text-slate-400 font-bold">→</span>
                          <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                            <span className="text-[11px] text-slate-500 whitespace-nowrap">Merge into</span>
                            <select
                              value={chosenTarget}
                              onChange={(e) =>
                                setSelectedMergeTargets((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.value,
                                }))
                              }
                              className="h-8 px-2 rounded-lg border border-teal-300 bg-teal-50/50 text-xs font-bold text-teal-900 max-w-[240px]"
                            >
                              {allCatChoices.map((cand) => (
                                <option key={cand} value={cand}>
                                  {cand}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={savingAliasId !== null}
                            onClick={() =>
                              applyAliasesToStateAndSave([
                                {
                                  id: t.id,
                                  category: t.category,
                                  raw_name: t.rawValue,
                                  canonical_name: chosenTarget,
                                },
                              ])
                            }
                            className="min-h-[36px] sm:min-h-0 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {savingAliasId === t.id ? "Merging..." : "Merge"}
                          </button>
                          <button
                            type="button"
                            disabled={savingAliasId !== null}
                            onClick={() => handleDismissTypoAsNew(t.id)}
                            className="min-h-[36px] sm:min-h-0 flex-1 sm:flex-initial inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            + Add as New
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Verify or edit any extracted invoice cell below, expand rows to inspect line items, then commit to Supabase.
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={handleCommitImport}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer w-full sm:w-auto shrink-0"
              >
                {importing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    {batchProgress
                      ? `Saving batch ${batchProgress.current} of ${batchProgress.total}...`
                      : "Committing to Supabase..."}
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" /> Commit to CRM (Supabase)
                  </>
                )}
              </button>
            </div>

            {importing && batchProgress && (
              <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                  <span>
                    Saving batch {batchProgress.current} of {batchProgress.total} (40 invoices/batch)...
                  </span>
                  <span className="tabular-nums">
                    {Math.round((batchProgress.current / batchProgress.total) * 100)}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-teal-200 overflow-hidden">
                  <div
                    className="h-full bg-teal-600 transition-all duration-200"
                    style={{ width: `${(batchProgress.current / batchProgress.total) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* Editable Grouped Invoices Table */}
            <div className="max-h-[460px] w-full overflow-auto -mx-3 px-3 sm:mx-0 sm:px-0 rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                  <tr>
                    <th className="py-2.5 px-2 w-7" />
                    <th className="py-2.5 px-2 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Date / Tab</th>
                    <th className="py-2.5 px-2 sticky left-0 bg-slate-50 z-20 whitespace-nowrap">Invoice No</th>
                    <th className="py-2.5 px-2">Division</th>
                    <th className="py-2.5 px-2">Institute</th>
                    <th className="py-2.5 px-2">Dr Name</th>
                    <th className="py-2.5 px-2">Case / Rep</th>
                    <th className="py-2.5 px-2 text-right">Items</th>
                    <th className="py-2.5 px-2 text-right">Cr Note</th>
                    <th className="py-2.5 px-2 text-right">Net Billed</th>
                    <th className="py-2.5 px-2 text-right">Paid</th>
                    <th className="py-2.5 px-2">Mode</th>
                    <th className="py-2.5 px-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {extractedInvoices.map((inv) => {
                    const isDup = existingInvNoSet.has(inv.invoice_no.trim().toLowerCase());
                    const isExpanded = expandedPreviewIds.has(inv.id);
                    const base = inv.items.reduce((s, it) => s + Number(it.amount || 0), 0);
                    const net = Math.max(0, base - Number(inv.cr_note || 0));

                    return (
                      <React.Fragment key={inv.id}>
                        <tr className={isDup && duplicateMode === "skip" ? "bg-amber-50/40" : "hover:bg-slate-50"}>
                          <td className="py-2 px-2">
                            <button
                              type="button"
                              onClick={() => toggleExpandPreview(inv.id)}
                              className="p-0.5 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                            >
                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            {isDup ? (
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  duplicateMode === "skip"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-sky-100 text-sky-800"
                                }`}
                              >
                                {duplicateMode === "skip" ? "SKIP" : "UPDATE"}
                              </span>
                            ) : (
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                NEW
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="date"
                              value={inv.invoice_date}
                              onChange={(e) => updatePreviewInvoice(inv.id, { invoice_date: e.target.value })}
                              className="h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                            />
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {inv.financial_month} • <span className="text-teal-700 font-medium">{inv.source_tab}</span>
                            </div>
                          </td>
                          <td className="py-2 px-2 sticky left-0 bg-white z-10 whitespace-nowrap">
                            <input
                              type="text"
                              value={inv.invoice_no}
                              onChange={(e) => updatePreviewInvoice(inv.id, { invoice_no: e.target.value })}
                              className="w-32 h-7 px-1.5 rounded border border-slate-200 text-[11px] font-semibold bg-white"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inv.division}
                              onChange={(e) =>
                                updatePreviewInvoice(inv.id, { division: e.target.value as DivisionName })
                              }
                              className="h-7 px-1.5 rounded border border-slate-200 text-[11px] font-semibold bg-white"
                            >
                              {DIVISIONS.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={inv.institute_name}
                              onChange={(e) => updatePreviewInvoice(inv.id, { institute_name: e.target.value })}
                              className="w-36 h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={inv.doctor_name}
                              onChange={(e) => updatePreviewInvoice(inv.id, { doctor_name: e.target.value })}
                              className="w-28 h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={inv.case_type}
                                onChange={(e) => updatePreviewInvoice(inv.id, { case_type: e.target.value })}
                                className="w-20 h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                              />
                              <input
                                type="text"
                                value={inv.sales_rep}
                                onChange={(e) => updatePreviewInvoice(inv.id, { sales_rep: e.target.value })}
                                className="w-20 h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => toggleExpandPreview(inv.id)}
                              className="font-bold text-teal-700 hover:underline cursor-pointer"
                            >
                              {inv.items.length} item{inv.items.length > 1 ? "s" : ""}
                            </button>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={inv.cr_note}
                              onChange={(e) =>
                                updatePreviewInvoice(inv.id, { cr_note: Math.max(0, Number(e.target.value)) })
                              }
                              className="w-20 h-7 px-1.5 rounded border border-slate-200 text-[11px] text-right tabular-nums bg-white"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatINR(net)}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={inv.paid_amount}
                              onChange={(e) =>
                                updatePreviewInvoice(inv.id, { paid_amount: Math.max(0, Number(e.target.value)) })
                              }
                              className="w-24 h-7 px-1.5 rounded border border-slate-200 text-[11px] text-right tabular-nums bg-white"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inv.payment_mode}
                              onChange={(e) =>
                                updatePreviewInvoice(inv.id, { payment_mode: e.target.value as PaymentMode })
                              }
                              className="h-7 px-1.5 rounded border border-slate-200 text-[11px] bg-white"
                            >
                              {PAYMENT_MODES.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removePreviewInvoice(inv.id)}
                              title="Exclude invoice"
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={14} className="px-6 py-2.5">
                              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                <table className="w-full text-[11px]">
                                  <thead>
                                    <tr className="bg-slate-100 text-slate-600 uppercase">
                                      <th className="py-1.5 px-3 text-left">#</th>
                                      <th className="py-1.5 px-3 text-left">Product Name</th>
                                      <th className="py-1.5 px-3 text-left">Manufacturer</th>
                                      <th className="py-1.5 px-3 text-right">QTY</th>
                                      <th className="py-1.5 px-3 text-right">Amount (₹)</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {inv.items.map((it, i) => (
                                      <tr key={it.id}>
                                        <td className="py-1.5 px-3 text-slate-400">{i + 1}</td>
                                        <td className="py-1.5 px-3">
                                          <input
                                            type="text"
                                            value={it.product_name}
                                            onChange={(e) =>
                                              updatePreviewItem(inv.id, it.id, { product_name: e.target.value })
                                            }
                                            className="w-full h-6 px-1.5 rounded border border-slate-200 font-medium"
                                          />
                                        </td>
                                        <td className="py-1.5 px-3">
                                          <input
                                            type="text"
                                            value={it.manufacturer}
                                            onChange={(e) =>
                                              updatePreviewItem(inv.id, it.id, { manufacturer: e.target.value })
                                            }
                                            className="w-36 h-6 px-1.5 rounded border border-slate-200"
                                          />
                                        </td>
                                        <td className="py-1.5 px-3 text-right">
                                          <input
                                            type="number"
                                            min={1}
                                            value={it.qty}
                                            onChange={(e) =>
                                              updatePreviewItem(inv.id, it.id, {
                                                qty: Math.max(1, Number(e.target.value)),
                                              })
                                            }
                                            className="w-16 h-6 px-1.5 rounded border border-slate-200 text-right tabular-nums"
                                          />
                                        </td>
                                        <td className="py-1.5 px-3 text-right">
                                          <input
                                            type="number"
                                            min={0}
                                            value={it.amount}
                                            onChange={(e) =>
                                              updatePreviewItem(inv.id, it.id, {
                                                amount: Math.max(0, Number(e.target.value)),
                                              })
                                            }
                                            className="w-24 h-6 px-1.5 rounded border border-slate-200 text-right tabular-nums font-semibold"
                                          />
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Report Export Center */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-4">
        <h2 className="text-base font-bold text-slate-900">One-Click Management Report Exports</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">Executive Summary</div>
              <p className="text-xs text-slate-500 mt-1">
                FY 2026–27 monthly billed, collected, pending dues & efficiency %
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportExecSummary}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">Doctor Leaderboard</div>
              <p className="text-xs text-slate-500 mt-1">
                Top 20 surgeons by revenue, case counts & unit volumes
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportDoctors}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">Full Sales Workbook</div>
              <p className="text-xs text-slate-500 mt-1">
                Complete multi-item surgical register exported as Excel (.xlsx)
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportFullExcel}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export .XLSX
            </button>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">Party Ledger Print/CSV</div>
              <select
                value={selectedInstId}
                onChange={(e) => setSelectedInstId(e.target.value)}
                className="w-full h-8 px-2 mt-1.5 rounded border border-slate-300 bg-white text-xs"
              >
                <option value="">Select hospital...</option>
                {institutes.map((inst) => (
                  <option key={inst.instituteId} value={inst.instituteId}>
                    {inst.instituteName}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedInstId}
              onClick={() => selectedInstId && onOpenInstituteLedger(selectedInstId)}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Open Party Ledger
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

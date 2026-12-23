"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  FileText,
  Layers,
  Stethoscope,
  Building2,
  PackageSearch,
  Settings2,
  FileSpreadsheet,
  Plus,
  Menu,
  X,
  Bot,
  Landmark,
} from "lucide-react";
import { formatINR } from "@/lib/format";
import { ConfigAliasRecord } from "@/lib/normalize";
import {
  ConfigItem,
  DistributorDirectoryEntry,
  DivisionName,
  InvoiceRecord,
  PartyLedgerEntryRecord,
  PartyNameMapping,
  TallyDebtorLedger,
} from "@/lib/types";
import { AiAnalyticsDrawer } from "./AiAnalyticsDrawer";
import { InvoiceFormModal } from "./InvoiceFormModal";
import { PaymentModal } from "./PaymentModal";
import { ExecutiveDashboardView } from "./views/ExecutiveDashboardView";
import { SalesRegisterView } from "./views/SalesRegisterView";
import { DivisionDashboardView } from "./views/DivisionDashboardView";
import { DoctorAnalyticsView } from "./views/DoctorAnalyticsView";
import { InstituteLedgerView } from "./views/InstituteLedgerView";
import { ProductAnalyticsView } from "./views/ProductAnalyticsView";
import { ConfigListsView } from "./views/ConfigListsView";
import { ImportExportView } from "./views/ImportExportView";
import { TallyReconciliationView } from "./views/TallyReconciliationView";

type NavPage =
  | "executive"
  | "sales"
  | "divisions"
  | "doctors"
  | "institutes"
  | "products"
  | "tally"
  | "config"
  | "import";

interface EmsurgAppProps {
  initialInvoices: InvoiceRecord[];
  initialConfigItems: ConfigItem[];
  initialTallyLedgers?: TallyDebtorLedger[];
  initialPartyMappings?: PartyNameMapping[];
  initialConfigAliases?: ConfigAliasRecord[];
  initialDistributorDirectory?: DistributorDirectoryEntry[];
  initialPartyLedgerEntries?: PartyLedgerEntryRecord[];
}

const NAV_ITEMS: { key: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "executive", label: "Executive Dashboard", icon: LayoutDashboard },
  { key: "sales", label: "Daily Sales & Invoices", icon: FileText },
  { key: "divisions", label: "Division Dashboards", icon: Layers },
  { key: "doctors", label: "Doctor Analytics", icon: Stethoscope },
  { key: "institutes", label: "Institutes & Ledger", icon: Building2 },
  { key: "products", label: "Products & Brands", icon: PackageSearch },
  { key: "tally", label: "Tally & Reconciliation", icon: Landmark },
  { key: "config", label: "Master Config Lists", icon: Settings2 },
  { key: "import", label: "Upload Raw Sheet & Tally", icon: FileSpreadsheet },
];

export function EmsurgApp({
  initialInvoices,
  initialConfigItems,
  initialTallyLedgers = [],
  initialPartyMappings = [],
  initialConfigAliases = [],
  initialDistributorDirectory = [],
  initialPartyLedgerEntries = [],
}: EmsurgAppProps) {
  const [page, setPage] = useState<NavPage>("executive");
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(initialInvoices);
  const [configItems, setConfigItems] = useState<ConfigItem[]>(initialConfigItems);
  const [tallyLedgers, setTallyLedgers] = useState<TallyDebtorLedger[]>(initialTallyLedgers);
  const [partyMappings, setPartyMappings] = useState<PartyNameMapping[]>(initialPartyMappings);
  const [configAliases, setConfigAliases] = useState<ConfigAliasRecord[]>(initialConfigAliases);
  const [distributorDirectory, setDistributorDirectory] = useState<DistributorDirectoryEntry[]>(
    initialDistributorDirectory
  );
  const [partyLedgerEntries, setPartyLedgerEntries] = useState<PartyLedgerEntryRecord[]>(
    initialPartyLedgerEntries
  );
  const [importInitialLane, setImportInitialLane] = useState<"sales" | "tally">("sales");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Navigation contextual states
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [activeDivision, setActiveDivision] = useState<DivisionName>("Arthroscopy");
  const [selectedInstituteId, setSelectedInstituteId] = useState<string | null>(null);

  // Modals & AI Drawer
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceRecord | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceRecord | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAiDrawerOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshData = useCallback(async () => {
    const [invRes, cfgRes, tallyRes, aliasRes, dirRes, ledgerRes] = await Promise.all([
      fetch("/api/invoices", { cache: "no-store" }),
      fetch("/api/config?includeInactive=true", { cache: "no-store" }),
      fetch("/api/tally", { cache: "no-store" }),
      fetch("/api/config/aliases", { cache: "no-store" }),
      fetch("/api/directory", { cache: "no-store" }),
      fetch("/api/ledger-entries", { cache: "no-store" }),
    ]);
    if (invRes.ok) {
      const data = await invRes.json();
      setInvoices(data.invoices);
    }
    if (cfgRes.ok) {
      const data = await cfgRes.json();
      setConfigItems(data.items);
    }
    if (tallyRes.ok) {
      const data = await tallyRes.json();
      setTallyLedgers(data.ledgers ?? []);
      setPartyMappings(data.mappings ?? []);
    }
    if (aliasRes.ok) {
      const data = await aliasRes.json();
      setConfigAliases(data.aliases ?? []);
    }
    if (dirRes.ok) {
      const data = await dirRes.json();
      setDistributorDirectory(data.entries ?? []);
    }
    if (ledgerRes.ok) {
      const data = await ledgerRes.json();
      setPartyLedgerEntries(data.entries ?? []);
    }
  }, []);

  const handleSeedSampleData = useCallback(async () => {
    setSeeding(true);
    try {
      const res = await fetch("/api/seed", { method: "POST", cache: "no-store" });
      if (res.ok) {
        await refreshData();
      }
    } finally {
      setSeeding(false);
    }
  }, [refreshData]);

  const suggestedInvoiceNo = useMemo(() => {
    let maxNum = invoices.length;
    for (const inv of invoices) {
      const match = inv.invoice_no.match(/(\d+)$/);
      if (match) {
        maxNum = Math.max(maxNum, Number(match[1]));
      }
    }
    return `EMS/26-27/${String(maxNum + 1).padStart(3, "0")}`;
  }, [invoices]);

  const quickTotals = useMemo(() => {
    let billed = 0;
    let due = 0;
    for (const i of invoices) {
      billed += i.net_total;
      due += i.pending_due;
    }
    return { billed, due };
  }, [invoices]);

  const handleDeleteInvoice = async (inv: InvoiceRecord) => {
    if (!window.confirm(`Delete surgical invoice ${inv.invoice_no} (${inv.institute_name})?`)) {
      return;
    }
    const res = await fetch(`/api/invoices/${inv.id}`, { method: "DELETE", cache: "no-store" });
    if (res.ok) {
      await refreshData();
    }
  };

  const openNewInvoice = () => {
    setEditingInvoice(null);
    setInvoiceModalOpen(true);
  };

  const openEditInvoice = (inv: InvoiceRecord) => {
    setEditingInvoice(inv);
    setInvoiceModalOpen(true);
  };

  const navigateToPage = (next: NavPage) => {
    setPage(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800 z-30">
        <div className="px-4 py-4 border-b border-slate-800">
          <div className="bg-white rounded-xl px-3 py-2 shadow-sm flex items-center justify-center">
            <img
              src="/emsurg-logo.png"
              alt="EMSURG — Surging Ahead"
              className="h-11 w-auto object-contain"
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between px-1">
            <span className="text-[11px] font-bold tracking-wider uppercase text-teal-400">
              EMSURG CRM
            </span>
            <span className="text-[10px] text-slate-400 truncate">Emsurg Healthcare</span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (item.key === "institutes") setSelectedInstituteId(null);
                  navigateToPage(item.key);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-teal-600 text-white shadow-sm"
                    : "text-slate-300 hover:text-white hover:bg-slate-800/80"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 bg-slate-950/50 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>FY 2026–27 Billed</span>
            <span className="font-bold text-white tabular-nums">{formatINR(quickTotals.billed, true)}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>Pending Dues</span>
            <span className="font-bold text-rose-400 tabular-nums">{formatINR(quickTotals.due, true)}</span>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-white flex flex-col h-full z-10 shadow-2xl">
            <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="bg-white rounded-xl px-2.5 py-1.5 shadow-sm inline-flex items-center justify-center max-w-full">
                  <img
                    src="/emsurg-logo.png"
                    alt="EMSURG — Surging Ahead"
                    className="h-9 w-auto object-contain"
                  />
                </div>
                <div className="mt-1.5 text-[11px] font-semibold text-teal-400 tracking-wide uppercase truncate">
                  EMSURG CRM • India
                </div>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.key === "institutes") setSelectedInstituteId(null);
                      navigateToPage(item.key);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active ? "bg-teal-600 text-white shadow-sm" : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>FY 2026–27 Billed</span>
                <span className="font-bold text-white tabular-nums">{formatINR(quickTotals.billed, true)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Pending Dues</span>
                <span className="font-bold text-rose-400 tabular-nums">{formatINR(quickTotals.due, true)}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 max-w-full">
        {/* Compact Sticky Top Utility Header */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img
                src="/emsurg-logo.png"
                alt="EMSURG"
                className="h-7 w-auto object-contain shrink-0"
              />
              <span className="font-bold text-xs tracking-wider uppercase text-teal-700 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded shrink-0">
                CRM
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="font-semibold text-slate-800 truncate">Emsurg Healthcare (India) Pvt. Ltd.</span>
              <span>•</span>
              <span className="whitespace-nowrap">FY 2026–27</span>
              <span>•</span>
              <span className="text-teal-700 font-semibold whitespace-nowrap">{invoices.length} Surgical Invoices</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Ask EMSURG AI"
              onClick={() => setAiDrawerOpen(true)}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <Bot className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-teal-600 shrink-0" />
              <span className="hidden sm:inline">Ask EMSURG AI</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-500">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={openNewInvoice}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline md:hidden">New Entry</span>
              <span className="hidden md:inline">New Surgical Entry / Invoice</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 sm:pb-10 max-w-[1440px] w-full mx-auto min-w-0">
          {page === "executive" && (
            <ExecutiveDashboardView
              invoices={invoices}
              tallyLedgers={tallyLedgers}
              onNewInvoice={openNewInvoice}
              onUploadRawSheet={() => navigateToPage("import")}
              onSeedSampleData={handleSeedSampleData}
              seeding={seeding}
              onNavigateDivision={(div) => {
                setActiveDivision(div);
                navigateToPage("divisions");
              }}
              onNavigateMonth={(monthKey) => {
                setSelectedMonth(monthKey);
                navigateToPage("sales");
              }}
            />
          )}

          {page === "sales" && (
            <SalesRegisterView
              invoices={invoices}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              onNewInvoice={openNewInvoice}
              onEditInvoice={openEditInvoice}
              onOpenPayment={(inv) => setPaymentInvoice(inv)}
              onDeleteInvoice={handleDeleteInvoice}
              onOpenInstituteLedger={(instId) => {
                setSelectedInstituteId(instId);
                navigateToPage("institutes");
              }}
            />
          )}

          {page === "divisions" && (
            <DivisionDashboardView
              invoices={invoices}
              activeDivision={activeDivision}
              onChangeDivision={setActiveDivision}
              onOpenInstituteLedger={(instId) => {
                setSelectedInstituteId(instId);
                navigateToPage("institutes");
              }}
            />
          )}

          {page === "doctors" && (
            <DoctorAnalyticsView
              invoices={invoices}
              configItems={configItems}
              onRefresh={refreshData}
            />
          )}

          {page === "institutes" && (
            <InstituteLedgerView
              invoices={invoices}
              distributorDirectory={distributorDirectory}
              tallyLedgers={tallyLedgers}
              partyLedgerEntries={partyLedgerEntries}
              selectedInstituteId={selectedInstituteId}
              onSelectInstitute={setSelectedInstituteId}
              onOpenPayment={(inv) => setPaymentInvoice(inv)}
              onRefresh={refreshData}
            />
          )}

          {page === "products" && <ProductAnalyticsView invoices={invoices} />}

          {page === "tally" && (
            <TallyReconciliationView
              ledgers={tallyLedgers}
              invoices={invoices}
              configItems={configItems}
              onRefresh={refreshData}
              onUploadTally={() => {
                setImportInitialLane("tally");
                navigateToPage("import");
              }}
              onOpenInstituteLedger={(instId) => {
                setSelectedInstituteId(instId);
                navigateToPage("institutes");
              }}
            />
          )}

          {page === "config" && (
            <ConfigListsView
              configItems={configItems}
              distributorDirectory={distributorDirectory}
              onRefresh={refreshData}
            />
          )}

          {page === "import" && (
            <ImportExportView
              invoices={invoices}
              configItems={configItems}
              partyMappings={partyMappings}
              configAliases={configAliases}
              initialLane={importInitialLane}
              onImportDone={refreshData}
              onNavigateTallyTab={() => navigateToPage("tally")}
              onSeedSampleData={handleSeedSampleData}
              seeding={seeding}
              onOpenInstituteLedger={(instId) => {
                setSelectedInstituteId(instId);
                navigateToPage("institutes");
              }}
            />
          )}
        </main>
      </div>

      {/* Global Modals */}
      <InvoiceFormModal
        open={invoiceModalOpen}
        onClose={() => {
          setInvoiceModalOpen(false);
          setEditingInvoice(null);
        }}
        onSaved={refreshData}
        configItems={configItems}
        editingInvoice={editingInvoice}
        suggestedInvoiceNo={suggestedInvoiceNo}
      />

      <PaymentModal
        invoice={paymentInvoice}
        onClose={() => setPaymentInvoice(null)}
        onSaved={refreshData}
      />

      {/* Floating Ask EMSURG AI Button */}
      {!aiDrawerOpen && (
        <button
          type="button"
          aria-label="Ask EMSURG AI"
          onClick={() => setAiDrawerOpen(true)}
          className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center justify-center gap-2 w-12 h-12 sm:w-auto sm:h-auto sm:px-4 sm:py-3 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xl border border-slate-700 transition-transform hover:scale-[1.02] cursor-pointer no-print"
        >
          <span className="w-7 h-7 sm:w-6 sm:h-6 rounded-full bg-teal-600 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-white" />
          </span>
          <span className="hidden sm:inline">Ask EMSURG AI</span>
          <kbd className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 border border-slate-700">
            Ctrl+K
          </kbd>
        </button>
      )}

      <AiAnalyticsDrawer open={aiDrawerOpen} onClose={() => setAiDrawerOpen(false)} />
    </div>
  );
}

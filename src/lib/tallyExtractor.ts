import * as XLSX from "xlsx";
import { TallyDebtorLedger, PartyNameMapping } from "./types";

export interface ExtractedTallyRow {
  id: string;
  period_label: string;
  zone_group: string;
  tally_party_name: string;
  crm_institute_name: string | null;
  match_source: "saved" | "alias" | "fuzzy" | "unmapped";
  opening_balance: number;
  debit_billed: number;
  credit_collected: number;
  closing_balance: number;
}

export interface TallyZoneSummary {
  zone_group: string;
  shortZone: string;
  period_label: string;
  partyCount: number;
  opening_balance: number;
  debit_billed: number;
  credit_collected: number;
  closing_balance: number;
}

export function formatShortZoneName(zoneGroup: string): string {
  return zoneGroup
    .replace(/\s+in\s+charge$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

const NOISE_WORDS = new Set([
  "hospital",
  "hospitals",
  "medical",
  "centre",
  "center",
  "research",
  "clinic",
  "multispeciality",
  "multispecialty",
  "superspecialty",
  "superspeciality",
  "pvt",
  "ltd",
  "limited",
  "private",
  "india",
  "dialysis",
  "unit",
  "trust",
  "foundation",
  "institute",
  "college",
  "healthcare",
  "health",
  "care",
  "and",
  "the",
  "of",
  "for",
  "a",
  "dr",
]);

function normalizeCoreTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[.&,()'’/-]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !NOISE_WORDS.has(t));
}

function compactAlphaNum(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const KNOWN_TALLY_TO_CRM_ALIASES: Record<string, string[]> = {
  "apollo gleneagles hospital": ["Apollo Hospital"],
  "apollo multispeciality hospital": ["Apollo Hospital"],
  "apollo multispeciality hospitals": ["Apollo Hospital"],
  "b p poddar": ["BP Poddar", "B.P. Poddar", "B P Poddar Hospital"],
  "b p poddar hospital": ["BP Poddar", "B.P. Poddar"],
  "shree jain research centre dialysis": ["Shree Jain", "Shree Jain Hospital"],
  "shree jain hospital": ["Shree Jain"],
  "amri hospital dhakuria": ["AMRI Dhakuria"],
  "amri hospitals dhakuria": ["AMRI Dhakuria"],
  "amri hospitals ltd dhakuria": ["AMRI Dhakuria"],
  "kpc medical college": ["KPC Medical"],
  "kpc medical college hospital": ["KPC Medical"],
  "fortis hospitals ltd": ["Fortis Hospital"],
  "fortis hospital anandapur": ["Fortis Hospital"],
  "calcutta medical research institute": ["CMRI"],
  "the calcutta medical research institute": ["CMRI"],
  "medica superspecialty hospital": ["Medica Superspecialty Hospital"],
  "woodlands multispeciality hospital": ["Woodlands Multispeciality Hospital"],
  "rabindranath tagore international institute": ["NH Rabindranath Tagore Hospital"],
};

export function matchTallyPartyToCrmInstitute(
  tallyPartyName: string,
  crmInstitutes: string[],
  savedMappings: PartyNameMapping[]
): { crm_institute_name: string | null; match_source: "saved" | "alias" | "fuzzy" | "unmapped" } {
  const cleanTally = tallyPartyName.trim();
  if (!cleanTally) return { crm_institute_name: null, match_source: "unmapped" };

  // 1. Saved persistent mapping from party_name_mappings
  const saved = savedMappings.find(
    (m) => m.tally_party_name.trim().toLowerCase() === cleanTally.toLowerCase()
  );
  if (saved) {
    return { crm_institute_name: saved.crm_institute_name, match_source: "saved" };
  }

  const instByLower = new Map(crmInstitutes.map((inst) => [inst.trim().toLowerCase(), inst]));
  const instByCompact = new Map(crmInstitutes.map((inst) => [compactAlphaNum(inst), inst]));

  // 2. Exact case-insensitive or compact alphanumeric match (e.g. "B.P.Poddar" -> "BP Poddar")
  const exact = instByLower.get(cleanTally.toLowerCase());
  if (exact) return { crm_institute_name: exact, match_source: "alias" };

  const compactTally = compactAlphaNum(cleanTally);
  const compactMatch = instByCompact.get(compactTally);
  if (compactMatch) return { crm_institute_name: compactMatch, match_source: "alias" };

  // 3. Known alias dictionary
  const spacedLower = cleanTally.toLowerCase().replace(/[.&,()/-]+/g, " ").replace(/\s+/g, " ").trim();
  const aliasCandidates = KNOWN_TALLY_TO_CRM_ALIASES[spacedLower];
  if (aliasCandidates) {
    for (const cand of aliasCandidates) {
      const hit = instByLower.get(cand.toLowerCase()) || instByCompact.get(compactAlphaNum(cand));
      if (hit) return { crm_institute_name: hit, match_source: "alias" };
    }
    // Even if CRM institute list doesn't yet have that canonical name, return primary canonical alias
    return { crm_institute_name: aliasCandidates[0], match_source: "alias" };
  }

  // 4. Core-token fuzzy matching against existing CRM institutes
  const tallyTokens = normalizeCoreTokens(cleanTally);
  if (tallyTokens.length === 0) return { crm_institute_name: null, match_source: "unmapped" };

  let bestInst: string | null = null;
  let bestScore = 0;

  for (const inst of crmInstitutes) {
    const instTokens = normalizeCoreTokens(inst);
    if (instTokens.length === 0) continue;

    // Exact core token sequence match (e.g. "shree jain" vs "shree jain")
    if (tallyTokens.join(" ") === instTokens.join(" ")) {
      return { crm_institute_name: inst, match_source: "fuzzy" };
    }

    // Core compact match (e.g. "bppoddar" vs "bppoddar")
    if (tallyTokens.join("") === instTokens.join("")) {
      return { crm_institute_name: inst, match_source: "fuzzy" };
    }

    const instSet = new Set(instTokens);
    const common = tallyTokens.filter((t) => instSet.has(t));
    if (common.length === 0) continue;

    const minLen = Math.min(tallyTokens.length, instTokens.length);
    const ratio = common.length / Math.max(tallyTokens.length, instTokens.length);

    // If all core tokens of the shorter name appear in the longer name and the match is distinctive
    if (common.length === minLen && common.join("").length >= 5) {
      const score = 0.7 + ratio * 0.3;
      if (score > bestScore) {
        bestScore = score;
        bestInst = inst;
      }
    }
  }

  if (bestInst && bestScore >= 0.75) {
    return { crm_institute_name: bestInst, match_source: "fuzzy" };
  }

  return { crm_institute_name: null, match_source: "unmapped" };
}

function hasCrTokenInFormat(formatStr?: string, numVal = 0): boolean {
  if (!formatStr) return false;
  const sections = formatStr.split(";");
  const activeSection =
    sections.length > 1 && numVal < 0
      ? sections[1]
      : sections.length > 2 && numVal === 0
      ? sections[2]
      : sections[0];
  return /"[^"]*\bcr\b[^"]*"|\bcr\b/i.test(activeSection);
}

function getSheetCellObj(
  sheet: XLSX.WorkSheet,
  absRow: number,
  absCol: number
): XLSX.CellObject | undefined {
  const addr = XLSX.utils.encode_cell({ r: absRow, c: absCol });
  return sheet[addr] as XLSX.CellObject | undefined;
}

function parseTallyBalanceCell(
  val: unknown,
  cellObj?: XLSX.CellObject,
  adjacentDrCr?: unknown,
  adjacentCellObj?: XLSX.CellObject
): number {
  const fmtStr = typeof cellObj?.z === "string" ? cellObj.z : undefined;
  const formattedText = typeof cellObj?.w === "string" ? cellObj.w.trim() : "";
  const adjTag = String(adjacentCellObj?.w ?? adjacentDrCr ?? "").trim().toLowerCase();

  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return 0;
    const isCr =
      /\bcr\b/i.test(formattedText) ||
      hasCrTokenInFormat(fmtStr, val) ||
      adjTag === "cr";
    const isDr =
      !isCr &&
      (/\bdr\b/i.test(formattedText) || adjTag === "dr");
    if (isCr) return val === 0 ? 0 : -Math.abs(val);
    if (isDr) return Math.abs(val);
    return val;
  }

  const raw = String(val).trim();
  if (!raw || raw === "-" || raw === "—") return 0;

  const isCr =
    /\bcr\b/i.test(raw) ||
    /\bcr\b/i.test(formattedText) ||
    hasCrTokenInFormat(fmtStr, 1) ||
    adjTag === "cr";
  const cleaned = raw.replace(/\b(dr|cr)\b/gi, "").replace(/[₹,\s]/g, "");
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return isCr ? (num === 0 ? 0 : -Math.abs(num)) : num;
}

function parseTallyUnsignedCell(val: unknown, cellObj?: XLSX.CellObject): number {
  if (typeof val === "number") return Number.isFinite(val) ? Math.abs(val) : 0;
  const raw = String(cellObj?.w ?? val ?? "").trim();
  if (!raw || raw === "-" || raw === "—") return 0;
  const cleaned = raw.replace(/\b(dr|cr)\b/gi, "").replace(/[₹,\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.abs(num) : 0;
}

const MONTH_ABBR_NUM: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export function parsePeriodStartDateScore(periodLabel: string): string {
  const m = String(periodLabel || "").match(/^\s*(\d{1,2})[-/\s]+([A-Za-z]{3,9})[-/\s]+(\d{2,4})\s+to\s+/i);
  if (!m) return "";
  const day = m[1].padStart(2, "0");
  const mon = MONTH_ABBR_NUM[m[2].slice(0, 3).toLowerCase()] || "00";
  const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${yr}-${mon}-${day}`;
}

export function parsePeriodEndDateScore(periodLabel: string): string {
  const m = String(periodLabel || "").match(/to\s+(\d{1,2})[-/\s]+([A-Za-z]{3,9})[-/\s]+(\d{2,4})/i);
  if (!m) return "";
  const day = m[1].padStart(2, "0");
  const mon = MONTH_ABBR_NUM[m[2].slice(0, 3).toLowerCase()] || "00";
  const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${yr}-${mon}-${day}`;
}

/**
 * Deduplicates Tally ledgers by (zone_group, tally_party_name) keeping only the latest period's row.
 * When two periods share the same end date (e.g. `1-Apr-26 to 23-Dec-26` vs `1-Nov-26 to 23-Dec-26`),
 * prefers the wider cumulative FY span (earlier start date) so full FY opening/debit/credit are preserved.
 */
export function deduplicateLatestTallyLedgers(ledgers: TallyDebtorLedger[]): TallyDebtorLedger[] {
  const bestByKey = new Map<string, TallyDebtorLedger>();
  for (const row of ledgers) {
    const key = `${row.zone_group.trim().toLowerCase()}::${row.tally_party_name.trim().toLowerCase()}`;
    const existing = bestByKey.get(key);
    if (!existing) {
      bestByKey.set(key, row);
      continue;
    }
    const rowEnd = parsePeriodEndDateScore(row.period_label);
    const curEnd = parsePeriodEndDateScore(existing.period_label);
    if (rowEnd > curEnd) {
      bestByKey.set(key, row);
    } else if (rowEnd === curEnd) {
      const rowStart = parsePeriodStartDateScore(row.period_label);
      const curStart = parsePeriodStartDateScore(existing.period_label);
      if (rowStart && curStart && rowStart !== curStart) {
        if (rowStart < curStart) {
          bestByKey.set(key, row);
        }
      } else if (String(row.updated_at || "") > String(existing.updated_at || "")) {
        bestByKey.set(key, row);
      }
    }
  }
  return Array.from(bestByKey.values());
}

const PERIOD_REGEX =
  /(\d{1,2}[-/\s][A-Za-z]{3,9}[-/\s]\d{2,4}\s+to\s+\d{1,2}[-/\s][A-Za-z]{3,9}[-/\s]\d{2,4})/i;

export function parseTallyWorkbook(
  wb: XLSX.WorkBook,
  crmInstitutes: string[],
  savedMappings: PartyNameMapping[]
): {
  rows: ExtractedTallyRow[];
  zoneSummaries: TallyZoneSummary[];
  detectedPeriod: string;
} {
  const allRows: ExtractedTallyRow[] = [];
  const zoneSummaries: TallyZoneSummary[] = [];
  let globalPeriod = "1-Apr-26 to 31-Oct-26";

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;

    const sheetRange = sheet["!ref"]
      ? XLSX.utils.decode_range(sheet["!ref"])
      : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    if (matrix.length === 0) continue;

    const getCell = (relRow: number, relCol: number): XLSX.CellObject | undefined => {
      if (relCol < 0) return undefined;
      return getSheetCellObj(sheet, sheetRange.s.r + relRow, sheetRange.s.c + relCol);
    };

    // 1. Extract period_label from rows 1-12
    let sheetPeriod = "";
    const topScan = Math.min(12, matrix.length);
    for (let r = 0; r < topScan; r++) {
      const lineText = (matrix[r] ?? []).map((c) => String(c ?? "").trim()).filter(Boolean).join(" ");
      const m = lineText.match(PERIOD_REGEX);
      if (m) {
        sheetPeriod = m[1].replace(/\s+/g, " ").trim();
        globalPeriod = sheetPeriod;
        break;
      }
    }
    if (!sheetPeriod) sheetPeriod = globalPeriod;

    // 2. Find header row containing "Particulars" (typically rows 9-14)
    let headerRowIdx = -1;
    let particularsCol = -1;
    let openingCol = -1;
    let debitCol = -1;
    let creditCol = -1;
    let nettCol = -1;
    let closingCol = -1;

    const headerScanLimit = Math.min(18, matrix.length);
    for (let r = 0; r < headerScanLimit; r++) {
      const row = matrix[r] ?? [];
      const idx = row.findIndex((cell) => {
        const s = String(cell ?? "").trim().toLowerCase();
        return s === "particulars" || s === "party name" || s === "ledger";
      });
      if (idx !== -1) {
        headerRowIdx = r;
        particularsCol = idx;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    // Inspect up to 3 header rows (headerRowIdx, +1, +2) to handle Tally 2-row & 3-row merged headers
    // e.g. Row 10/11: "Particulars" | "Opening" | ... | "Closing"
    //      Row 11/12: ""            | "Balance" | "Debit" | "Credit" | "Balance"
    const headerRows: unknown[][] = [];
    let lastHeaderRowIdx = headerRowIdx;
    for (let r = headerRowIdx; r < Math.min(matrix.length, headerRowIdx + 3); r++) {
      const candidate = matrix[r] ?? [];
      if (r === headerRowIdx) {
        headerRows.push(candidate);
        continue;
      }
      const isSubHeader = candidate.some((cell) => {
        const s = String(cell ?? "").trim().toLowerCase();
        return (
          s === "debit" ||
          s === "credit" ||
          s === "balance" ||
          s === "opening" ||
          s === "closing" ||
          s === "opening balance" ||
          s === "closing balance" ||
          s.includes("debit") ||
          s.includes("credit") ||
          s.includes("nett") ||
          s.includes("transactions") ||
          (s.includes("balance") && !/\d/.test(s))
        );
      });
      if (isSubHeader) {
        headerRows.push(candidate);
        lastHeaderRowIdx = r;
      } else {
        break;
      }
    }

    const dataStartRow = lastHeaderRowIdx + 1;
    const maxCols = Math.max(...headerRows.map((row) => row.length));

    const cellLower = (rIdx: number, cIdx: number) =>
      String(headerRows[rIdx]?.[cIdx] ?? "").trim().toLowerCase();

    // 1. Detect Debit, Credit, and Nett Transactions columns first
    for (let r = headerRows.length - 1; r >= 0; r--) {
      for (let c = particularsCol + 1; c < maxCols; c++) {
        const s = cellLower(r, c);
        if (debitCol === -1 && (s === "debit" || s === "dr" || s.includes("debit"))) {
          debitCol = c;
        } else if (creditCol === -1 && (s === "credit" || s === "cr" || s.includes("credit"))) {
          creditCol = c;
        } else if (
          nettCol === -1 &&
          (s.includes("nett") || s === "net" || s.includes("net trans") || s === "transactions")
        ) {
          nettCol = c;
        }
      }
      if (debitCol !== -1 && creditCol !== -1) break;
    }

    // Also scan combined vertical header labels for "Nett Transactions" (e.g. stacked "Nett" / "Transactions")
    if (nettCol === -1 && debitCol === -1 && creditCol === -1) {
      for (let c = particularsCol + 1; c < maxCols; c++) {
        const combined = headerRows.map((_, r) => cellLower(r, c)).filter(Boolean).join(" ");
        if (combined.includes("nett") || combined.includes("net trans") || combined.includes("transactions")) {
          nettCol = c;
          break;
        }
      }
    }

    // 2. Detect Opening & Closing Balance columns without overlapping Debit/Credit/Nett
    for (let c = particularsCol + 1; c < maxCols; c++) {
      if (c === debitCol || c === creditCol || c === nettCol) continue;
      const combined = headerRows.map((_, r) => cellLower(r, c)).filter(Boolean).join(" ");
      if (openingCol === -1 && combined.includes("open")) {
        openingCol = c;
      } else if (closingCol === -1 && combined.includes("clos")) {
        closingCol = c;
      }
    }

    // 3. Fallback for "Balance" sub-headers positioned left of Debit/Nett / right of Credit/Nett
    if (openingCol === -1 || closingCol === -1) {
      const midCol = debitCol !== -1 ? debitCol : nettCol;
      const rightPivot = creditCol !== -1 ? creditCol : nettCol;
      for (let c = particularsCol + 1; c < maxCols; c++) {
        if (c === debitCol || c === creditCol || c === nettCol) continue;
        const combined = headerRows.map((_, r) => cellLower(r, c)).filter(Boolean).join(" ");
        if (!combined.includes("balance")) continue;
        if (openingCol === -1 && (midCol === -1 || c < midCol)) {
          openingCol = c;
        } else if (closingCol === -1 && (rightPivot === -1 || c > rightPivot)) {
          closingCol = c;
        }
      }
    }

    // 4. Positional fallback for standard Tally 5-col (Opening | Debit | Credit | Closing) & 4-col (Opening | Nett | Closing)
    if (debitCol === -1 && creditCol === -1 && openingCol !== -1 && closingCol !== -1) {
      if (closingCol - openingCol >= 3) {
        debitCol = openingCol + 1;
        creditCol = openingCol + 2;
      } else if (nettCol === -1 && closingCol - openingCol === 2) {
        nettCol = openingCol + 1;
      }
    }

    // 3. Parse party rows
    const zoneRows: ExtractedTallyRow[] = [];
    for (let r = dataStartRow; r < matrix.length; r++) {
      const row = matrix[r] ?? [];
      const partyRaw = String(row[particularsCol] ?? "").trim();
      if (!partyRaw) continue;

      const lower = partyRaw.toLowerCase();
      if (
        lower === "grand total" ||
        lower === "total" ||
        lower === "sub total" ||
        lower === "particulars" ||
        lower.startsWith("total ") ||
        lower.includes("(as per details)")
      ) {
        continue;
      }

      const openingVal =
        openingCol !== -1
          ? parseTallyBalanceCell(
              row[openingCol],
              getCell(r, openingCol),
              row[openingCol + 1],
              getCell(r, openingCol + 1)
            )
          : 0;

      let debitVal = debitCol !== -1 ? parseTallyUnsignedCell(row[debitCol], getCell(r, debitCol)) : 0;
      let creditVal = creditCol !== -1 ? parseTallyUnsignedCell(row[creditCol], getCell(r, creditCol)) : 0;

      // Support 4-col Tally exports with single "Nett Transactions" column
      if (debitCol === -1 && creditCol === -1 && nettCol !== -1) {
        const nettVal = parseTallyBalanceCell(
          row[nettCol],
          getCell(r, nettCol),
          row[nettCol + 1],
          getCell(r, nettCol + 1)
        );
        if (nettVal >= 0) {
          debitVal = nettVal;
          creditVal = 0;
        } else {
          debitVal = 0;
          creditVal = Math.abs(nettVal);
        }
      }

      const closingVal =
        closingCol !== -1
          ? parseTallyBalanceCell(
              row[closingCol],
              getCell(r, closingCol),
              row[closingCol + 1],
              getCell(r, closingCol + 1)
            )
          : 0;

      // Skip zero/empty decorative rows
      if (openingVal === 0 && debitVal === 0 && creditVal === 0 && closingVal === 0) {
        continue;
      }

      const matched = matchTallyPartyToCrmInstitute(partyRaw, crmInstitutes, savedMappings);

      zoneRows.push({
        id: `${sheetName}-${r}`,
        period_label: sheetPeriod,
        zone_group: sheetName.trim(),
        tally_party_name: partyRaw,
        crm_institute_name: matched.crm_institute_name,
        match_source: matched.match_source,
        opening_balance: Math.round(openingVal * 100) / 100,
        debit_billed: Math.round(debitVal * 100) / 100,
        credit_collected: Math.round(creditVal * 100) / 100,
        closing_balance: Math.round(closingVal * 100) / 100,
      });
    }

    if (zoneRows.length > 0) {
      allRows.push(...zoneRows);
      zoneSummaries.push({
        zone_group: sheetName.trim(),
        shortZone: formatShortZoneName(sheetName.trim()),
        period_label: sheetPeriod,
        partyCount: zoneRows.length,
        opening_balance: zoneRows.reduce((s, x) => s + x.opening_balance, 0),
        debit_billed: zoneRows.reduce((s, x) => s + x.debit_billed, 0),
        credit_collected: zoneRows.reduce((s, x) => s + x.credit_collected, 0),
        closing_balance: zoneRows.reduce((s, x) => s + x.closing_balance, 0),
      });
    }
  }

  return { rows: allRows, zoneSummaries, detectedPeriod: globalPeriod };
}

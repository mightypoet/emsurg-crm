import { ConfigCategory, DivisionName, PaymentMode } from "./types";

const KNOWN_INSTITUTE_ALIASES: Record<string, string> = {
  "amri dhakuria": "AMRI Dhakuria",
  "amri hospital dhakuria": "AMRI Dhakuria",
  "amri mukundapur": "AMRI Mukundapur",
  "amri salt lake": "AMRI Salt Lake",
  kpc: "KPC Medical",
  "kpc medical": "KPC Medical",
  "kpc medical college": "KPC Medical",
  apollo: "Apollo Hospital",
  "apollo hospital": "Apollo Hospital",
  "apollo gleneagles": "Apollo Hospital",
  "apollo multispeciality": "Apollo Hospital",
  "apollo multispeciality hospital": "Apollo Hospital",
  fortis: "Fortis Hospital",
  "fortis hospital": "Fortis Hospital",
  "fortis anandapur": "Fortis Hospital",
  cmri: "CMRI",
  "calcutta medical research institute": "CMRI",
  helios: "Helios Medical",
  "helios medical": "Helios Medical",
  medica: "Medica Superspecialty Hospital",
  "medica superspecialty": "Medica Superspecialty Hospital",
  "medica superspecialty hospital": "Medica Superspecialty Hospital",
  peerless: "Peerless Hospital",
  "peerless hospital": "Peerless Hospital",
  woodlands: "Woodlands Multispeciality Hospital",
  "woodlands hospital": "Woodlands Multispeciality Hospital",
  "woodlands multispeciality hospital": "Woodlands Multispeciality Hospital",
  desun: "Desun Hospital",
  "desun hospital": "Desun Hospital",
  "belle vue": "Belle Vue Clinic",
  "belle vue clinic": "Belle Vue Clinic",
  "rn tagore": "NH Rabindranath Tagore Hospital",
  "nh rtiics": "NH Rabindranath Tagore Hospital",
  "nh rabindranath tagore hospital": "NH Rabindranath Tagore Hospital",
};

const KNOWN_MANUFACTURER_ALIASES: Record<string, string> = {
  "s&n": "Smith & Nephew",
  "s & n": "Smith & Nephew",
  sn: "Smith & Nephew",
  "smith & nephew": "Smith & Nephew",
  "smith and nephew": "Smith & Nephew",
  "smith&nephew": "Smith & Nephew",
  osteocare: "Osteocare",
  "osteo care": "Osteocare",
  local: "Local",
  mj: "MJ Surgical",
  "mj surgical": "MJ Surgical",
  "m.j. surgical": "MJ Surgical",
  conmed: "ConMed",
  stryker: "Stryker",
  dc: "DC",
  npwt: "NPWT",
  mdl: "MDL",
  nipro: "Nipro",
  "b braun": "B. Braun",
  "b. braun": "B. Braun",
  "b.braun": "B. Braun",
  bbraun: "B. Braun",
  tecres: "Tecres",
  tecrecs: "Tecres",
  tecrec: "Tecres",
  "cure surgical": "Cure Surgicals",
  "cure surgicals": "Cure Surgicals",
};

const KNOWN_CASE_TYPE_ALIASES: Record<string, string> = {
  "acl/menicus": "ACL/MENISCUS",
  "acl/meniiscus": "ACL/MENISCUS",
  "acl/meniscuus": "ACL/MENISCUS",
  "acl/meniscus": "ACL/MENISCUS",
  meniiscus: "MENISCUS",
  menicus: "MENISCUS",
  meniscuus: "MENISCUS",
  meniscus: "MENISCUS",
  laterjet: "LATARJET",
  latarjet: "LATARJET",
  avalsion: "AVULSION",
  avulsion: "AVULSION",
  "pcl avalsion": "PCL AVULSION",
  "pcl avulsion": "PCL AVULSION",
};

export function canonicalizeName(category: ConfigCategory, raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();

  if (category === "institute") {
    if (KNOWN_INSTITUTE_ALIASES[lower]) return KNOWN_INSTITUTE_ALIASES[lower];
  }

  if (category === "manufacturer") {
    if (KNOWN_MANUFACTURER_ALIASES[lower]) return KNOWN_MANUFACTURER_ALIASES[lower];
  }

  if (category === "doctor") {
    // Normalize "dr. s. pal" / "dr s pal" -> "Dr S Pal"
    let doc = cleaned.replace(/^dr\.?\s*/i, "Dr ");
    doc = doc.replace(/\./g, " ").replace(/\s+/g, " ").trim();
    return doc
      .split(" ")
      .map((part) => (part.length <= 2 ? part.charAt(0).toUpperCase() + part.slice(1) : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
      .join(" ");
  }

  if (category === "case_type") {
    const slashNorm = lower.replace(/\s*\/\s*/g, "/");
    if (KNOWN_CASE_TYPE_ALIASES[slashNorm]) return KNOWN_CASE_TYPE_ALIASES[slashNorm];
    const upperKeys = new Set([
      "acl",
      "pcl",
      "mpfl",
      "acj",
      "ta",
      "ankle",
      "regeneten",
      "npwt",
      "meniscus",
      "latarjet",
      "avulsion",
      "bulk",
      "capital",
      "diagnostic",
      "shoulder",
    ]);
    if (upperKeys.has(lower)) return cleaned.toUpperCase();
  }

  return cleaned;
}

export function stripKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export type ResolverCategory = "institute" | "doctor" | "manufacturer" | "case_type";

export interface ConfigAliasRecord {
  id?: string;
  category: ResolverCategory;
  raw_name: string;
  canonical_name: string;
  created_at?: string;
}

export interface TypoSuggestion {
  id: string;
  category: ResolverCategory;
  rawValue: string;
  suggestedTarget: string;
  alternatives: string[];
  score: number;
  occurrences: number;
}

export interface ConfigResolver {
  exactMap: Record<ResolverCategory, Map<string, string>>;
  strippedMap: Record<ResolverCategory, Map<string, string>>;
  candidates: Record<ResolverCategory, string[]>;
}

const GENERIC_STOPWORDS = new Set([
  "hospital",
  "hospitals",
  "medical",
  "centre",
  "center",
  "clinic",
  "institute",
  "nursing",
  "home",
  "multispeciality",
  "multispecialty",
  "superspecialty",
  "superspeciality",
  "healthcare",
  "surgical",
  "surgicals",
  "pvt",
  "ltd",
  "dr",
]);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let curr = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function significantTokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0 && !GENERIC_STOPWORDS.has(t));
}

function parseDoctorSignature(name: string): { initials: string[]; surname: string } {
  const clean = name
    .replace(/^dr\.?\s*/i, "")
    .replace(/[^a-z0-9\s]/gi, " ")
    .toLowerCase()
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { initials: [], surname: "" };
  if (parts.length === 1) return { initials: [], surname: parts[0] };
  return {
    initials: parts.slice(0, -1).map((p) => p[0]),
    surname: parts[parts.length - 1],
  };
}

export function computeNameSimilarity(
  category: ResolverCategory,
  rawName: string,
  candidateName: string
): number {
  const sA = stripKey(rawName);
  const sB = stripKey(candidateName);
  if (!sA || !sB) return 0;
  if (sA === sB) return 1;

  // Avoid false fuzzy merges on short clinical codes like ACL vs PCL, TA vs NA, DC vs DR
  if (Math.max(sA.length, sB.length) <= 4) return 0;

  if (category === "doctor") {
    const sigA = parseDoctorSignature(rawName);
    const sigB = parseDoctorSignature(candidateName);
    if (sigA.initials.length > 0 && sigB.initials.length > 0) {
      if (sigA.initials[0] !== sigB.initials[0]) return 0;
    }
    if (sigA.surname.length >= 3 && sigB.surname.length >= 3) {
      const sDist = levenshtein(sigA.surname, sigB.surname);
      const sMax = Math.max(sigA.surname.length, sigB.surname.length);
      const surnameSim = 1 - sDist / sMax;
      if (surnameSim < 0.6) return 0;
      return surnameSim;
    }
  }

  const fullDist = levenshtein(sA, sB);
  const fullSim = 1 - fullDist / Math.max(sA.length, sB.length);

  const tokA = significantTokens(rawName);
  const tokB = significantTokens(candidateName);
  if (tokA.length > 0 && tokB.length > 0) {
    const coreA = tokA.join("");
    const coreB = tokB.join("");
    if (Math.max(coreA.length, coreB.length) <= 3) return fullSim;
    const coreDist = levenshtein(coreA, coreB);
    const coreSim = 1 - coreDist / Math.max(coreA.length, coreB.length);

    // Require meaningful core similarity so "Apollo Hospital" doesn't match "Medica Hospital"
    if (coreSim < 0.58) return 0;
    return Math.max(coreSim, fullSim);
  }

  return fullSim;
}

export function buildConfigResolver(
  configItems: { category: string; name: string; is_active?: number; is_archived?: boolean }[],
  aliases: ConfigAliasRecord[] = []
): ConfigResolver {
  const cats: ResolverCategory[] = ["institute", "doctor", "manufacturer", "case_type"];
  const exactMap = {
    institute: new Map<string, string>(),
    doctor: new Map<string, string>(),
    manufacturer: new Map<string, string>(),
    case_type: new Map<string, string>(),
  };
  const strippedMap = {
    institute: new Map<string, string>(),
    doctor: new Map<string, string>(),
    manufacturer: new Map<string, string>(),
    case_type: new Map<string, string>(),
  };
  const candidateSets = {
    institute: new Set<string>(),
    doctor: new Set<string>(),
    manufacturer: new Set<string>(),
    case_type: new Set<string>(),
  };

  for (const item of configItems) {
    if (item.is_archived || item.is_active === 0) continue;
    const cat = item.category as ResolverCategory;
    if (!cats.includes(cat)) continue;
    const clean = item.name.trim().replace(/\s+/g, " ");
    if (!clean) continue;
    candidateSets[cat].add(clean);
    exactMap[cat].set(clean.toLowerCase(), clean);
    const sk = stripKey(clean);
    if (sk && !strippedMap[cat].has(sk)) {
      strippedMap[cat].set(sk, clean);
    }
  }

  for (const al of aliases) {
    const cat = al.category;
    if (!cats.includes(cat)) continue;
    const raw = al.raw_name?.trim();
    const target = al.canonical_name?.trim();
    if (!raw || !target) continue;
    candidateSets[cat].add(target);
    exactMap[cat].set(raw.toLowerCase(), target);
    const sk = stripKey(raw);
    if (sk) {
      strippedMap[cat].set(sk, target);
    }
  }

  return {
    exactMap,
    strippedMap,
    candidates: {
      institute: Array.from(candidateSets.institute).sort((a, b) => a.localeCompare(b)),
      doctor: Array.from(candidateSets.doctor).sort((a, b) => a.localeCompare(b)),
      manufacturer: Array.from(candidateSets.manufacturer).sort((a, b) => a.localeCompare(b)),
      case_type: Array.from(candidateSets.case_type).sort((a, b) => a.localeCompare(b)),
    },
  };
}

export function resolveNameWithConfig(
  category: ResolverCategory,
  rawName: string,
  resolver: ConfigResolver
): { value: string; matched: boolean; autoNormalized: boolean } {
  const cleaned = rawName.trim().replace(/\s+/g, " ");
  if (!cleaned) return { value: "", matched: false, autoNormalized: false };

  // Prefer explicit deterministic typo/alias canonicalization before stale config matches
  const canon = canonicalizeName(category, cleaned);
  if (canon && canon.toLowerCase() !== cleaned.toLowerCase()) {
    const canonExact = resolver.exactMap[category].get(canon.toLowerCase());
    if (canonExact) {
      return { value: canonExact, matched: true, autoNormalized: canonExact !== rawName.trim() };
    }
    const canonStripped = resolver.strippedMap[category].get(stripKey(canon));
    if (canonStripped) {
      return { value: canonStripped, matched: true, autoNormalized: canonStripped !== rawName.trim() };
    }
    return { value: canon, matched: false, autoNormalized: true };
  }

  const exact = resolver.exactMap[category].get(cleaned.toLowerCase());
  if (exact) {
    return { value: exact, matched: true, autoNormalized: exact !== rawName.trim() };
  }

  const sk = stripKey(cleaned);
  if (sk) {
    const byStripped = resolver.strippedMap[category].get(sk);
    if (byStripped) {
      return { value: byStripped, matched: true, autoNormalized: byStripped !== rawName.trim() };
    }
  }

  const canonStripped = resolver.strippedMap[category].get(stripKey(canon));
  if (canonStripped) {
    return {
      value: canonStripped,
      matched: true,
      autoNormalized: canonStripped !== rawName.trim(),
    };
  }

  return { value: canon || cleaned, matched: false, autoNormalized: (canon || cleaned) !== rawName.trim() };
}

export function findFuzzyCandidates(
  category: ResolverCategory,
  rawName: string,
  resolver: ConfigResolver,
  threshold = 0.72
): { target: string; score: number }[] {
  const candidates = resolver.candidates[category];
  if (!candidates || candidates.length === 0) return [];
  const scored: { target: string; score: number }[] = [];
  for (const cand of candidates) {
    const score = computeNameSimilarity(category, rawName, cand);
    if (score >= threshold) {
      scored.push({ target: cand, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.target.localeCompare(b.target));
  return scored.slice(0, 5);
}

const ARTHROSCOPY_MFR_REGEX =
  /\b(smith(?:\s*(?:&|and)\s*nephew)?|s\s*&\s*n|osteocare|osteo\s*care|local|m\.?\s*j\.?\s*surgical|\bmj|euro\s*screw)\b/i;

const DIALYSIS_MFR_REGEX =
  /\b(dialysis|dc|fluid|fresenius|nipro|b\.?\s*braun|bbraun|consumables|raw\s*material)\b/i;

const NPWT_MFR_REGEX = /\b(npwt|cell\s*surg|cellsurg)\b/i;

const BONESURG_MFR_REGEX = /\bbonesurg\b/i;

const SPINE_MFR_REGEX = /\b(tecres|tecrecs|tecrec|teknimed|kypho|cure\s*surgicals?|spine)\b/i;

const MDL_MFR_REGEX = /\b(mdl|needle|medicine)\b/i;

const OTHERS_MFR_REGEX = /\b(medbone|extra|others?)\b/i;

export function isArthroscopyManufacturer(raw?: string): boolean {
  const s = (raw || "").trim();
  if (!s) return false;
  return ARTHROSCOPY_MFR_REGEX.test(s);
}

export function inferDivision(params: {
  explicitDivision?: string;
  manufacturer?: string;
  product?: string;
  caseType?: string;
  fallback?: DivisionName;
}): DivisionName {
  const explicit = (params.explicitDivision || "").trim().toLowerCase();
  if (explicit.includes("spine")) return "Spine";
  if (explicit.includes("other")) return "Others";
  if (explicit.includes("dialys")) return "Dialysis";
  if (/\bmdl\b/i.test(explicit)) return "MDL";
  if (explicit.includes("npwt") || explicit.includes("wound")) return "NPWT";
  if (explicit.includes("bone") || explicit.includes("trauma")) return "Bonesurg";
  if (explicit.includes("arthro")) return "Arthroscopy";

  const mfr = (params.manufacturer || "").trim().toLowerCase();
  const prod = (params.product || "").trim().toLowerCase();
  const ct = (params.caseType || "").trim().toLowerCase();
  const mfrAndProd = `${mfr} ${prod}`.trim();
  const fullBlob = `${mfr} ${prod} ${ct}`.trim();

  // 1. Dialysis: Fluid, DC, Fresenius, Dialysis, Consumables, Raw Material, Nipro, B. Braun & dialysis consumables
  if (
    DIALYSIS_MFR_REGEX.test(mfr) ||
    mfrAndProd.includes("dialys") ||
    mfrAndProd.includes("dialyser") ||
    mfrAndProd.includes("dialyzer") ||
    mfrAndProd.includes("dc - dry citrate") ||
    mfrAndProd.includes("dry citrate") ||
    mfrAndProd.includes("dc - powder") ||
    mfrAndProd.includes("dc - dry powder") ||
    mfrAndProd.includes("dc powder") ||
    mfrAndProd.includes("dry powder") ||
    mfrAndProd.includes("bicarb") ||
    mfrAndProd.includes("bi bag") ||
    mfrAndProd.includes("bibag") ||
    mfrAndProd.includes("dextrose") ||
    mfrAndProd.includes("potassium free") ||
    mfrAndProd.includes("citrosteril") ||
    mfrAndProd.includes("diasafe") ||
    mfrAndProd.includes("blood tubing") ||
    mfrAndProd.includes("citric acid") ||
    mfrAndProd.includes("sodium hypo") ||
    mfrAndProd.includes("formalin") ||
    mfrAndProd.includes("diakit") ||
    mfrAndProd.includes("diaclean") ||
    mfrAndProd.includes("on & off") ||
    mfrAndProd.includes("aquasurg") ||
    mfrAndProd.includes("low calcium") ||
    mfrAndProd.includes("calcium free") ||
    mfrAndProd.includes("calcium anhydrous") ||
    mfrAndProd.includes("magnesium chloride") ||
    mfrAndProd.includes("acetic acid") ||
    mfrAndProd.includes("sodium chloride") ||
    mfrAndProd.includes("hemodialysis") ||
    mfrAndProd.includes("haemodialysis") ||
    mfrAndProd.includes("av fistula") ||
    mfrAndProd.includes("citrate powder") ||
    /\bdc\s*-\s*(powder|dry|citrate|bicarb|part)/i.test(mfrAndProd)
  ) {
    return "Dialysis";
  }

  // 2. NPWT: NPWT, Cell Surg & wound/canister kits
  if (
    NPWT_MFR_REGEX.test(mfr) ||
    /\bnpwt\b/i.test(fullBlob) ||
    mfrAndProd.includes("pico") ||
    mfrAndProd.includes("renasys") ||
    mfrAndProd.includes("canister") ||
    mfrAndProd.includes("wound care") ||
    mfrAndProd.includes("foam dressing") ||
    mfrAndProd.includes("cell surg") ||
    /(premium|economy)\s+(small|medium|large)\s+kit/i.test(prod)
  ) {
    return "NPWT";
  }

  // 3. Bonesurg: Bonesurg
  if (
    BONESURG_MFR_REGEX.test(mfr) ||
    mfrAndProd.includes("bonesurg") ||
    (!mfr &&
      (mfrAndProd.includes("locking plate") ||
        /\b(lcp|pfna|dhs)\b/i.test(mfrAndProd) ||
        mfrAndProd.includes("bipolar") ||
        mfrAndProd.includes("distal radius") ||
        mfrAndProd.includes("proximal tibia") ||
        mfrAndProd.includes("prosthesis")))
  ) {
    return "Bonesurg";
  }

  // 4. Spine: Tecres, Teknimed, Kypho, Cure Surgicals
  if (
    SPINE_MFR_REGEX.test(mfr) ||
    prod.includes("mendec") ||
    prod.includes("cemex") ||
    prod.includes("kypho") ||
    /guardian\s+(cement|cannula|needle|balloon|passing)/i.test(prod) ||
    prod.includes("redura") ||
    prod.includes("opacity") ||
    prod.includes("highv") ||
    /\bmis\s+(screw|poly|rod)/i.test(prod) ||
    prod.includes("anyplus") ||
    prod.includes("peek cage") ||
    prod.includes("baguera") ||
    prod.includes("romeo 2") ||
    prod.includes("cement filler")
  ) {
    return "Spine";
  }

  // 5. MDL: Needle, Medicine, MDL
  if (
    MDL_MFR_REGEX.test(mfr) ||
    /\bmdl\b/i.test(fullBlob) ||
    fullBlob.includes("mdl-") ||
    fullBlob.includes("mdl ") ||
    (!isArthroscopyManufacturer(mfr) &&
      (prod.includes("pickup needle") ||
        prod.includes("jamblu") ||
        prod.includes("jamble") ||
        prod.includes("jamshidi") ||
        prod.includes("osteo j") ||
        prod.includes("huber needle") ||
        prod.includes("bone marrow needle") ||
        /\billy\b/i.test(prod) ||
        prod.includes("chemoport") ||
        prod.includes("bionic screw")))
  ) {
    return "MDL";
  }

  // 6. Arthroscopy: Smith (Smith & Nephew), Osteocare, Local, MJ Surgical, Euroscrew
  if (isArthroscopyManufacturer(mfr)) {
    return "Arthroscopy";
  }

  // 7. Others: Medbone, Extra & any unmapped non-empty manufacturer
  if (OTHERS_MFR_REGEX.test(mfr) || mfr) {
    return "Others";
  }

  // Manufacturer missing: inspect product/case keywords
  if (
    prod.includes("regeneten") ||
    prod.includes("healicoil") ||
    prod.includes("ultrabutton") ||
    prod.includes("endobutton") ||
    prod.includes("biosure") ||
    prod.includes("fast-fix") ||
    prod.includes("q-fix") ||
    prod.includes("footprint") ||
    /\b(acl|pcl|mpfl|acj|menisc|shoulder|ankle|arthro)\b/i.test(`${prod} ${ct}`)
  ) {
    return "Arthroscopy";
  }

  return params.fallback ?? "Others";
}

export function inferItemDivision(
  item: { manufacturer?: string | null; product_name?: string | null },
  fallback?: DivisionName
): DivisionName {
  const mfr = (item.manufacturer || "").trim().toLowerCase();
  const prod = (item.product_name || "").trim().toLowerCase();
  const mfrAndProd = `${mfr} ${prod}`.trim();

  // Enforce strict 7-division line-item brand boundaries first
  if (
    NPWT_MFR_REGEX.test(mfr) ||
    /\bnpwt\b/i.test(prod) ||
    mfrAndProd.includes("pico") ||
    mfrAndProd.includes("renasys") ||
    mfrAndProd.includes("canister") ||
    mfrAndProd.includes("wound care") ||
    mfrAndProd.includes("foam dressing") ||
    /(premium|economy)\s+(small|medium|large)\s+kit/i.test(prod)
  ) {
    return "NPWT";
  }

  if (DIALYSIS_MFR_REGEX.test(mfr)) {
    return "Dialysis";
  }

  if (BONESURG_MFR_REGEX.test(mfr)) {
    return "Bonesurg";
  }

  if (ARTHROSCOPY_MFR_REGEX.test(mfr)) {
    return "Arthroscopy";
  }

  if (SPINE_MFR_REGEX.test(mfr)) {
    return "Spine";
  }

  if (MDL_MFR_REGEX.test(mfr)) {
    return "MDL";
  }

  if (OTHERS_MFR_REGEX.test(mfr) || mfr) {
    return "Others";
  }

  return inferDivision({
    manufacturer: "",
    product: item.product_name || "",
    fallback,
  });
}

const DIVISION_PRIORITY: DivisionName[] = [
  "Arthroscopy",
  "Bonesurg",
  "NPWT",
  "Spine",
  "Dialysis",
  "MDL",
  "Others",
];

export function inferDivisionFromItems(
  items: { manufacturer?: string | null; product_name?: string | null; amount?: number | null }[],
  options?: {
    explicitDivision?: string;
    caseType?: string;
    fallback?: DivisionName;
  }
): DivisionName {
  const explicit = (options?.explicitDivision || "").trim();
  if (explicit) {
    return inferDivision({
      explicitDivision: explicit,
      manufacturer: items.map((i) => i.manufacturer || "").join(" "),
      product: items.map((i) => i.product_name || "").join(" "),
      caseType: options?.caseType,
      fallback: options?.fallback,
    });
  }

  if (!items || items.length === 0) {
    return inferDivision({ caseType: options?.caseType, fallback: options?.fallback });
  }

  const scores = new Map<DivisionName, { amount: number; maxItem: number; count: number }>();
  for (const it of items) {
    const div = inferItemDivision(it, options?.fallback);
    const amt = Math.max(0, Number(it.amount || 0));
    const prev = scores.get(div) ?? { amount: 0, maxItem: 0, count: 0 };
    prev.amount += amt;
    if (amt > prev.maxItem) prev.maxItem = amt;
    prev.count += 1;
    scores.set(div, prev);
  }

  let winner: DivisionName = options?.fallback ?? "Arthroscopy";
  let bestAmount = -1;
  let bestMaxItem = -1;
  let bestCount = -1;
  for (const [div, s] of scores.entries()) {
    const betterAmount = s.amount > bestAmount;
    const tiedAmountBetterItem = s.amount === bestAmount && s.maxItem > bestMaxItem;
    const tiedItemBetterCount =
      s.amount === bestAmount && s.maxItem === bestMaxItem && s.count > bestCount;
    const tiedAllBetterPriority =
      s.amount === bestAmount &&
      s.maxItem === bestMaxItem &&
      s.count === bestCount &&
      DIVISION_PRIORITY.indexOf(div) < DIVISION_PRIORITY.indexOf(winner);

    if (betterAmount || tiedAmountBetterItem || tiedItemBetterCount || tiedAllBetterPriority) {
      winner = div;
      bestAmount = s.amount;
      bestMaxItem = s.maxItem;
      bestCount = s.count;
    }
  }
  return winner;
}

export function normalizePaymentMode(raw?: string): PaymentMode {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return "Credit";
  if (s.includes("neft") || s.includes("rtgs") || s.includes("imps") || s.includes("bank") || s.includes("transfer")) {
    return "NEFT";
  }
  if (s.includes("cheq") || s.includes("chq") || s.includes("dd")) return "Cheque";
  if (s.includes("upi") || s.includes("gpay") || s.includes("phonepe") || s.includes("paytm")) return "UPI";
  if (s.includes("cash")) return "Cash";
  return "Credit";
}

const INVOICE_INSTITUTE_GROUP_ALIASES: Record<string, string> = {
  "lifelinx surgimed pvt ltd": "Lifelinx",
  "m/s pan asia pharmaceuticals": "Pan Asia",
  "baksi orthopaedic": "Baksi Orthopaedics",
  "baksi orthopeadics": "Baksi Orthopaedics",
  "nipun medical": "Nipun Siliguri",
  "sytco inc": "Sytco",
};

/**
 * Resolves known multi-spelling invoice institute names into their canonical CRM institute
 * for reconciliation and FIFO settlement grouping (e.g. Lifelinx + LIFELINX SURGIMED PVT LTD).
 */
export function resolveCanonicalCrmInstituteName(rawInstituteName: string): string {
  const clean = String(rawInstituteName || "").trim();
  if (!clean) return "";
  return INVOICE_INSTITUTE_GROUP_ALIASES[clean.toLowerCase()] || clean;
}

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
    const upperKeys = new Set(["acl", "pcl", "mpfl", "acj", "ta", "ankle", "regeneten", "npwt"]);
    if (upperKeys.has(lower)) return cleaned.toUpperCase();
  }

  return cleaned;
}

export function inferDivision(params: {
  explicitDivision?: string;
  manufacturer?: string;
  product?: string;
  caseType?: string;
  fallback?: DivisionName;
}): DivisionName {
  const explicit = (params.explicitDivision || "").trim().toLowerCase();
  if (explicit.includes("dialys")) return "Dialysis";
  if (/\bmdl\b/i.test(explicit)) return "MDL";
  if (explicit.includes("npwt") || explicit.includes("wound")) return "NPWT";
  if (explicit.includes("bone") || explicit.includes("trauma")) return "Bonesurg";
  if (explicit.includes("arthro")) return "Arthroscopy";

  const blob = `${params.manufacturer || ""} ${params.product || ""} ${params.caseType || ""}`.toLowerCase();

  // Dialysis products & keywords (check before Arthroscopy default)
  if (
    blob.includes("dialys") ||
    blob.includes("dc - dry citrate") ||
    blob.includes("dry citrate") ||
    blob.includes("dc - powder") ||
    blob.includes("dc - dry powder") ||
    blob.includes("dc powder") ||
    blob.includes("dry powder") ||
    blob.includes("bicarb") ||
    blob.includes("hemodialysis") ||
    blob.includes("haemodialysis") ||
    blob.includes("dialyzer") ||
    blob.includes("dialyser") ||
    blob.includes("av fistula") ||
    blob.includes("citrate powder") ||
    /\bdc\s*-\s*(powder|dry|citrate|bicarb|part)/i.test(blob)
  ) {
    return "Dialysis";
  }

  // MDL division keywords
  if (/\bmdl\b/i.test(blob) || blob.includes("mdl-") || blob.includes("mdl ")) {
    return "MDL";
  }

  if (
    blob.includes("npwt") ||
    blob.includes("pico") ||
    blob.includes("renasys") ||
    blob.includes("canister") ||
    blob.includes("wound care") ||
    blob.includes("foam dressing")
  ) {
    return "NPWT";
  }

  if (
    blob.includes("bonesurg") ||
    blob.includes("locking plate") ||
    blob.includes("lcp") ||
    blob.includes("pfna") ||
    blob.includes("dhs") ||
    blob.includes("bipolar") ||
    blob.includes("nail") ||
    blob.includes("trauma") ||
    blob.includes("distal radius") ||
    blob.includes("proximal tibia") ||
    blob.includes("prosthesis")
  ) {
    return "Bonesurg";
  }

  if (
    blob.includes("smith") ||
    blob.includes("regeneten") ||
    blob.includes("healicoil") ||
    blob.includes("ultrabutton") ||
    blob.includes("endobutton") ||
    blob.includes("biosure") ||
    blob.includes("fast-fix") ||
    blob.includes("q-fix") ||
    blob.includes("footprint") ||
    blob.includes("acl") ||
    blob.includes("menisc") ||
    blob.includes("shoulder") ||
    blob.includes("mpfl") ||
    blob.includes("acj") ||
    blob.includes("ankle") ||
    blob.includes("arthro")
  ) {
    return "Arthroscopy";
  }

  return params.fallback ?? "Arthroscopy";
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

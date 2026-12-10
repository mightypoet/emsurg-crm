import { deriveFinancialMonth } from "./format";
import { supabase } from "./supabase";
import { ConfigCategory, DivisionName, PaymentMode } from "./types";

const globalForSeed = globalThis as unknown as {
  __emsurgSeedDone?: boolean;
  __emsurgSeedPromise?: Promise<void>;
};

interface SeedConfig {
  category: ConfigCategory;
  name: string;
  meta?: Record<string, string>;
}

export const CONFIG_SEEDS: SeedConfig[] = [
  // Institutes / Hospitals
  { category: "institute", name: "Apollo Hospital", meta: { city: "Kolkata", type: "Hospital" } },
  { category: "institute", name: "Fortis Hospital", meta: { city: "Anandapur", type: "Hospital" } },
  { category: "institute", name: "CMRI", meta: { city: "Alipore", type: "Hospital" } },
  { category: "institute", name: "Helios Medical", meta: { city: "Kolkata", type: "Distributor" } },
  { category: "institute", name: "AMRI Dhakuria", meta: { city: "Dhakuria", type: "Hospital" } },
  { category: "institute", name: "KPC Medical", meta: { city: "Jadavpur", type: "Hospital" } },
  { category: "institute", name: "Medica Superspecialty Hospital", meta: { city: "Mukundapur", type: "Hospital" } },
  { category: "institute", name: "Peerless Hospital", meta: { city: "Panchasayar", type: "Hospital" } },
  { category: "institute", name: "Woodlands Multispeciality Hospital", meta: { city: "Alipore", type: "Hospital" } },
  { category: "institute", name: "Desun Hospital", meta: { city: "Kasba", type: "Hospital" } },
  { category: "institute", name: "Belle Vue Clinic", meta: { city: "Loudon Street", type: "Hospital" } },
  { category: "institute", name: "NH Rabindranath Tagore Hospital", meta: { city: "Mukundapur", type: "Hospital" } },

  // Doctors
  { category: "doctor", name: "Dr S Pal", meta: { specialty: "Arthroscopy & Sports Medicine" } },
  { category: "doctor", name: "Dr K Bhattacharya", meta: { specialty: "Shoulder & Knee Arthroscopy" } },
  { category: "doctor", name: "Dr A Kar", meta: { specialty: "Orthopedic & Sports Injury" } },
  { category: "doctor", name: "Dr K Nag", meta: { specialty: "Arthroscopy & Joint Preservation" } },
  { category: "doctor", name: "Dr R Chatterjee", meta: { specialty: "Orthopedic Trauma" } },
  { category: "doctor", name: "Dr S Mukherjee", meta: { specialty: "Joint Replacement & Arthroscopy" } },
  { category: "doctor", name: "Dr P Sengupta", meta: { specialty: "Complex Trauma & Bonesurg" } },
  { category: "doctor", name: "Dr A Roy", meta: { specialty: "Plastic & Reconstructive / NPWT" } },
  { category: "doctor", name: "Dr D Banerjee", meta: { specialty: "Sports Orthopedics" } },
  { category: "doctor", name: "Dr M Ghosh", meta: { specialty: "Diabetic Foot & Wound Care" } },
  { category: "doctor", name: "Dr T Dasgupta", meta: { specialty: "Orthopedic Surgery" } },
  { category: "doctor", name: "Dr N Sarkar", meta: { specialty: "Shoulder & Elbow Surgery" } },

  // Manufacturers
  { category: "manufacturer", name: "Smith & Nephew" },
  { category: "manufacturer", name: "Osteocare" },
  { category: "manufacturer", name: "Local" },
  { category: "manufacturer", name: "MJ Surgical" },
  { category: "manufacturer", name: "ConMed" },
  { category: "manufacturer", name: "Stryker" },

  // Products
  { category: "product", name: "Healicoil Regenesorb 4.5mm", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Healicoil Regenesorb 5.5mm", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Healicoil PK 4.5mm", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Regeneten Bioinductive Implant Kit", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "UltraButton Adjustable Fixation", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "EndoButton CL Ultra", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Biosure Regenesorb Interference Screw", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Fast-Fix 360 Meniscal Repair", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Q-Fix All-Suture Anchor 1.8mm", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Footprint Ultra PK Anchor", meta: { division: "Arthroscopy", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "Cannulated Titanium Screw 4.0mm", meta: { division: "Arthroscopy", defaultManufacturer: "Osteocare" } },
  { category: "product", name: "Arthroscopy Tubing & Shaver Blade", meta: { division: "Arthroscopy", defaultManufacturer: "Local" } },
  { category: "product", name: "ACL Titanium Button & Loop", meta: { division: "Arthroscopy", defaultManufacturer: "MJ Surgical" } },
  { category: "product", name: "MPFL FiberTape Anchor Set", meta: { division: "Arthroscopy", defaultManufacturer: "Osteocare" } },
  { category: "product", name: "Distal Radius Locking Plate", meta: { division: "Bonesurg", defaultManufacturer: "Osteocare" } },
  { category: "product", name: "Proximal Tibia LCP Plate", meta: { division: "Bonesurg", defaultManufacturer: "Osteocare" } },
  { category: "product", name: "PFNA Intramedullary Nail", meta: { division: "Bonesurg", defaultManufacturer: "MJ Surgical" } },
  { category: "product", name: "DHS Barrel Plate System", meta: { division: "Bonesurg", defaultManufacturer: "MJ Surgical" } },
  { category: "product", name: "Bipolar Hip Prosthesis", meta: { division: "Bonesurg", defaultManufacturer: "Local" } },
  { category: "product", name: "PICO 7 Single Use NPWT System", meta: { division: "NPWT", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "RENASYS Touch NPWT Canister 800ml", meta: { division: "NPWT", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "RENASYS Foam Dressing Kit Large", meta: { division: "NPWT", defaultManufacturer: "Smith & Nephew" } },
  { category: "product", name: "NPWT Gauze Dressing Kit Medium", meta: { division: "NPWT", defaultManufacturer: "Local" } },

  // Case Types
  { category: "case_type", name: "ACL" },
  { category: "case_type", name: "Meniscus" },
  { category: "case_type", name: "Shoulder" },
  { category: "case_type", name: "REGENETEN" },
  { category: "case_type", name: "ANKLE" },
  { category: "case_type", name: "MPFL" },
  { category: "case_type", name: "ACJ" },
  { category: "case_type", name: "Diagnostic" },
  { category: "case_type", name: "TA" },
  { category: "case_type", name: "Trauma" },
  { category: "case_type", name: "NPWT Wound Care" },

  // Sales Reps
  { category: "sales_rep", name: "Rahul Sen" },
  { category: "sales_rep", name: "Subhajit Bose" },
  { category: "sales_rep", name: "Anirban Das" },
  { category: "sales_rep", name: "Sourav Mondal" },
  { category: "sales_rep", name: "Priya Sharma" },
];

interface SeedInvoice {
  invoice_no: string;
  invoice_date: string;
  division: DivisionName;
  institute: string;
  doctor: string;
  case_type: string;
  sales_rep: string;
  cr_note: number;
  paid_amount: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  notes?: string;
  items: { product: string; manufacturer: string; qty: number; amount: number }[];
}

const INVOICE_SEEDS: SeedInvoice[] = [
  // APRIL 2026
  {
    invoice_no: "EMS/26-27/001",
    invoice_date: "2026-04-04",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr S Pal",
    case_type: "REGENETEN",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 168000,
    payment_mode: "NEFT",
    payment_date: "2026-04-28",
    items: [
      { product: "Regeneten Bioinductive Implant Kit", manufacturer: "Smith & Nephew", qty: 1, amount: 112000 },
      { product: "Healicoil Regenesorb 4.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 46000 },
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 2, amount: 10000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/002",
    invoice_date: "2026-04-09",
    division: "Arthroscopy",
    institute: "Fortis Hospital",
    doctor: "Dr K Bhattacharya",
    case_type: "ACL",
    sales_rep: "Subhajit Bose",
    cr_note: 4500,
    paid_amount: 82500,
    payment_mode: "Cheque",
    payment_date: "2026-05-06",
    items: [
      { product: "UltraButton Adjustable Fixation", manufacturer: "Smith & Nephew", qty: 1, amount: 38000 },
      { product: "Biosure Regenesorb Interference Screw", manufacturer: "Smith & Nephew", qty: 1, amount: 28500 },
      { product: "Fast-Fix 360 Meniscal Repair", manufacturer: "Smith & Nephew", qty: 1, amount: 20500 },
    ],
  },
  {
    invoice_no: "EMS/26-27/003",
    invoice_date: "2026-04-14",
    division: "Arthroscopy",
    institute: "AMRI Dhakuria",
    doctor: "Dr A Kar",
    case_type: "Shoulder",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 94000,
    payment_mode: "NEFT",
    payment_date: "2026-05-12",
    items: [
      { product: "Healicoil Regenesorb 5.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 52000 },
      { product: "Footprint Ultra PK Anchor", manufacturer: "Smith & Nephew", qty: 1, amount: 29000 },
      { product: "Cannulated Titanium Screw 4.0mm", manufacturer: "Osteocare", qty: 2, amount: 13000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/004",
    invoice_date: "2026-04-21",
    division: "Bonesurg",
    institute: "KPC Medical",
    doctor: "Dr P Sengupta",
    case_type: "Trauma",
    sales_rep: "Anirban Das",
    cr_note: 2000,
    paid_amount: 56000,
    payment_mode: "Cheque",
    payment_date: "2026-05-19",
    items: [
      { product: "Proximal Tibia LCP Plate", manufacturer: "Osteocare", qty: 1, amount: 36000 },
      { product: "PFNA Intramedullary Nail", manufacturer: "MJ Surgical", qty: 1, amount: 22000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/005",
    invoice_date: "2026-04-26",
    division: "NPWT",
    institute: "CMRI",
    doctor: "Dr A Roy",
    case_type: "NPWT Wound Care",
    sales_rep: "Priya Sharma",
    cr_note: 0,
    paid_amount: 48500,
    payment_mode: "UPI",
    payment_date: "2026-05-10",
    items: [
      { product: "PICO 7 Single Use NPWT System", manufacturer: "Smith & Nephew", qty: 2, amount: 34000 },
      { product: "RENASYS Foam Dressing Kit Large", manufacturer: "Smith & Nephew", qty: 3, amount: 14500 },
    ],
  },

  // MAY 2026
  {
    invoice_no: "EMS/26-27/006",
    invoice_date: "2026-05-05",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr K Nag",
    case_type: "Shoulder",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 124000,
    payment_mode: "NEFT",
    payment_date: "2026-06-02",
    items: [
      { product: "Healicoil Regenesorb 4.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 46000 },
      { product: "Q-Fix All-Suture Anchor 1.8mm", manufacturer: "Smith & Nephew", qty: 3, amount: 72000 },
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 1, amount: 6000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/007",
    invoice_date: "2026-05-11",
    division: "Arthroscopy",
    institute: "Helios Medical",
    doctor: "Dr S Pal",
    case_type: "ACL",
    sales_rep: "Subhajit Bose",
    cr_note: 3000,
    paid_amount: 92000,
    payment_mode: "NEFT",
    payment_date: "2026-06-08",
    items: [
      { product: "EndoButton CL Ultra", manufacturer: "Smith & Nephew", qty: 2, amount: 52000 },
      { product: "Biosure Regenesorb Interference Screw", manufacturer: "Smith & Nephew", qty: 2, amount: 43000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/008",
    invoice_date: "2026-05-16",
    division: "Arthroscopy",
    institute: "Medica Superspecialty Hospital",
    doctor: "Dr K Bhattacharya",
    case_type: "REGENETEN",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 158000,
    payment_mode: "NEFT",
    payment_date: "2026-06-15",
    items: [
      { product: "Regeneten Bioinductive Implant Kit", manufacturer: "Smith & Nephew", qty: 1, amount: 112000 },
      { product: "Healicoil PK 4.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 46000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/009",
    invoice_date: "2026-05-22",
    division: "Bonesurg",
    institute: "Peerless Hospital",
    doctor: "Dr R Chatterjee",
    case_type: "Trauma",
    sales_rep: "Anirban Das",
    cr_note: 0,
    paid_amount: 64000,
    payment_mode: "Cheque",
    payment_date: "2026-06-25",
    items: [
      { product: "Distal Radius Locking Plate", manufacturer: "Osteocare", qty: 2, amount: 44000 },
      { product: "DHS Barrel Plate System", manufacturer: "MJ Surgical", qty: 1, amount: 20000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/010",
    invoice_date: "2026-05-28",
    division: "NPWT",
    institute: "Fortis Hospital",
    doctor: "Dr M Ghosh",
    case_type: "NPWT Wound Care",
    sales_rep: "Priya Sharma",
    cr_note: 1500,
    paid_amount: 42000,
    payment_mode: "NEFT",
    payment_date: "2026-06-20",
    items: [
      { product: "RENASYS Touch NPWT Canister 800ml", manufacturer: "Smith & Nephew", qty: 4, amount: 28000 },
      { product: "RENASYS Foam Dressing Kit Large", manufacturer: "Smith & Nephew", qty: 3, amount: 15500 },
    ],
  },

  // JUNE 2026
  {
    invoice_no: "EMS/26-27/011",
    invoice_date: "2026-06-04",
    division: "Arthroscopy",
    institute: "CMRI",
    doctor: "Dr S Pal",
    case_type: "Meniscus",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 76000,
    payment_mode: "NEFT",
    payment_date: "2026-07-03",
    items: [
      { product: "Fast-Fix 360 Meniscal Repair", manufacturer: "Smith & Nephew", qty: 3, amount: 61500 },
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 2, amount: 14500 },
    ],
  },
  {
    invoice_no: "EMS/26-27/012",
    invoice_date: "2026-06-10",
    division: "Arthroscopy",
    institute: "AMRI Dhakuria",
    doctor: "Dr K Nag",
    case_type: "ANKLE",
    sales_rep: "Sourav Mondal",
    cr_note: 2500,
    paid_amount: 69500,
    payment_mode: "Cheque",
    payment_date: "2026-07-18",
    items: [
      { product: "Q-Fix All-Suture Anchor 1.8mm", manufacturer: "Smith & Nephew", qty: 2, amount: 48000 },
      { product: "Cannulated Titanium Screw 4.0mm", manufacturer: "Osteocare", qty: 3, amount: 24000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/013",
    invoice_date: "2026-06-18",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr A Kar",
    case_type: "MPFL",
    sales_rep: "Subhajit Bose",
    cr_note: 0,
    paid_amount: 88000,
    payment_mode: "NEFT",
    payment_date: "2026-07-22",
    items: [
      { product: "MPFL FiberTape Anchor Set", manufacturer: "Osteocare", qty: 2, amount: 54000 },
      { product: "Healicoil PK 4.5mm", manufacturer: "Smith & Nephew", qty: 1, amount: 23000 },
      { product: "ACL Titanium Button & Loop", manufacturer: "MJ Surgical", qty: 1, amount: 11000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/014",
    invoice_date: "2026-06-25",
    division: "Bonesurg",
    institute: "Desun Hospital",
    doctor: "Dr P Sengupta",
    case_type: "Trauma",
    sales_rep: "Anirban Das",
    cr_note: 0,
    paid_amount: 45000,
    payment_mode: "NEFT",
    payment_date: "2026-08-02",
    items: [
      { product: "PFNA Intramedullary Nail", manufacturer: "MJ Surgical", qty: 2, amount: 44000 },
      { product: "Bipolar Hip Prosthesis", manufacturer: "Local", qty: 1, amount: 32000 },
    ],
  },

  // JULY 2026
  {
    invoice_no: "EMS/26-27/015",
    invoice_date: "2026-07-06",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr S Pal",
    case_type: "REGENETEN",
    sales_rep: "Rahul Sen",
    cr_note: 5000,
    paid_amount: 185000,
    payment_mode: "NEFT",
    payment_date: "2026-08-10",
    items: [
      { product: "Regeneten Bioinductive Implant Kit", manufacturer: "Smith & Nephew", qty: 1, amount: 112000 },
      { product: "Healicoil Regenesorb 5.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 52000 },
      { product: "Footprint Ultra PK Anchor", manufacturer: "Smith & Nephew", qty: 1, amount: 26000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/016",
    invoice_date: "2026-07-12",
    division: "Arthroscopy",
    institute: "Fortis Hospital",
    doctor: "Dr K Bhattacharya",
    case_type: "ACJ",
    sales_rep: "Subhajit Bose",
    cr_note: 0,
    paid_amount: 74000,
    payment_mode: "NEFT",
    payment_date: "2026-08-18",
    items: [
      { product: "EndoButton CL Ultra", manufacturer: "Smith & Nephew", qty: 2, amount: 52000 },
      { product: "ACL Titanium Button & Loop", manufacturer: "MJ Surgical", qty: 2, amount: 22000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/017",
    invoice_date: "2026-07-19",
    division: "NPWT",
    institute: "Woodlands Multispeciality Hospital",
    doctor: "Dr A Roy",
    case_type: "NPWT Wound Care",
    sales_rep: "Priya Sharma",
    cr_note: 0,
    paid_amount: 55000,
    payment_mode: "Cheque",
    payment_date: "2026-08-29",
    items: [
      { product: "PICO 7 Single Use NPWT System", manufacturer: "Smith & Nephew", qty: 3, amount: 51000 },
      { product: "NPWT Gauze Dressing Kit Medium", manufacturer: "Local", qty: 4, amount: 14000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/018",
    invoice_date: "2026-07-26",
    division: "Arthroscopy",
    institute: "Helios Medical",
    doctor: "Dr D Banerjee",
    case_type: "ACL",
    sales_rep: "Sourav Mondal",
    cr_note: 0,
    paid_amount: 60000,
    payment_mode: "UPI",
    payment_date: "2026-08-22",
    items: [
      { product: "UltraButton Adjustable Fixation", manufacturer: "Smith & Nephew", qty: 2, amount: 76000 },
      { product: "Biosure Regenesorb Interference Screw", manufacturer: "Smith & Nephew", qty: 1, amount: 28000 },
    ],
  },

  // AUGUST 2026
  {
    invoice_no: "EMS/26-27/019",
    invoice_date: "2026-08-03",
    division: "Arthroscopy",
    institute: "CMRI",
    doctor: "Dr K Bhattacharya",
    case_type: "Shoulder",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 112000,
    payment_mode: "NEFT",
    payment_date: "2026-09-04",
    items: [
      { product: "Healicoil Regenesorb 4.5mm", manufacturer: "Smith & Nephew", qty: 3, amount: 69000 },
      { product: "Q-Fix All-Suture Anchor 1.8mm", manufacturer: "Smith & Nephew", qty: 2, amount: 48000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/020",
    invoice_date: "2026-08-11",
    division: "Arthroscopy",
    institute: "AMRI Dhakuria",
    doctor: "Dr S Pal",
    case_type: "ACL",
    sales_rep: "Subhajit Bose",
    cr_note: 4000,
    paid_amount: 50000,
    payment_mode: "NEFT",
    payment_date: "2026-09-12",
    items: [
      { product: "UltraButton Adjustable Fixation", manufacturer: "Smith & Nephew", qty: 1, amount: 38000 },
      { product: "Biosure Regenesorb Interference Screw", manufacturer: "Smith & Nephew", qty: 2, amount: 56000 },
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 1, amount: 6000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/021",
    invoice_date: "2026-08-17",
    division: "Bonesurg",
    institute: "NH Rabindranath Tagore Hospital",
    doctor: "Dr S Mukherjee",
    case_type: "Trauma",
    sales_rep: "Anirban Das",
    cr_note: 0,
    paid_amount: 72000,
    payment_mode: "Cheque",
    payment_date: "2026-09-25",
    items: [
      { product: "Proximal Tibia LCP Plate", manufacturer: "Osteocare", qty: 2, amount: 72000 },
      { product: "Distal Radius Locking Plate", manufacturer: "Osteocare", qty: 1, amount: 22000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/022",
    invoice_date: "2026-08-24",
    division: "Arthroscopy",
    institute: "Belle Vue Clinic",
    doctor: "Dr A Kar",
    case_type: "TA",
    sales_rep: "Sourav Mondal",
    cr_note: 0,
    paid_amount: 54000,
    payment_mode: "NEFT",
    payment_date: "2026-09-19",
    items: [
      { product: "Footprint Ultra PK Anchor", manufacturer: "Smith & Nephew", qty: 2, amount: 54000 },
    ],
  },

  // SEPTEMBER 2026
  {
    invoice_no: "EMS/26-27/023",
    invoice_date: "2026-09-02",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr S Pal",
    case_type: "REGENETEN",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 140000,
    payment_mode: "NEFT",
    payment_date: "2026-10-08",
    items: [
      { product: "Regeneten Bioinductive Implant Kit", manufacturer: "Smith & Nephew", qty: 1, amount: 112000 },
      { product: "Healicoil Regenesorb 4.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 46000 },
      { product: "Cannulated Titanium Screw 4.0mm", manufacturer: "Osteocare", qty: 2, amount: 14000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/024",
    invoice_date: "2026-09-09",
    division: "Arthroscopy",
    institute: "Fortis Hospital",
    doctor: "Dr K Nag",
    case_type: "Diagnostic",
    sales_rep: "Subhajit Bose",
    cr_note: 0,
    paid_amount: 34000,
    payment_mode: "Cash",
    payment_date: "2026-09-20",
    items: [
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 4, amount: 24000 },
      { product: "Cannulated Titanium Screw 4.0mm", manufacturer: "Osteocare", qty: 2, amount: 10000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/025",
    invoice_date: "2026-09-16",
    division: "NPWT",
    institute: "Medica Superspecialty Hospital",
    doctor: "Dr M Ghosh",
    case_type: "NPWT Wound Care",
    sales_rep: "Priya Sharma",
    cr_note: 2000,
    paid_amount: 35000,
    payment_mode: "NEFT",
    payment_date: "2026-10-14",
    items: [
      { product: "PICO 7 Single Use NPWT System", manufacturer: "Smith & Nephew", qty: 2, amount: 34000 },
      { product: "RENASYS Touch NPWT Canister 800ml", manufacturer: "Smith & Nephew", qty: 3, amount: 21000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/026",
    invoice_date: "2026-09-24",
    division: "Arthroscopy",
    institute: "KPC Medical",
    doctor: "Dr N Sarkar",
    case_type: "ANKLE",
    sales_rep: "Sourav Mondal",
    cr_note: 0,
    paid_amount: 40000,
    payment_mode: "Cheque",
    payment_date: "2026-10-28",
    items: [
      { product: "Q-Fix All-Suture Anchor 1.8mm", manufacturer: "Smith & Nephew", qty: 2, amount: 48000 },
      { product: "MPFL FiberTape Anchor Set", manufacturer: "Osteocare", qty: 1, amount: 26000 },
    ],
  },

  // OCTOBER 2026
  {
    invoice_no: "EMS/26-27/027",
    invoice_date: "2026-10-05",
    division: "Arthroscopy",
    institute: "Apollo Hospital",
    doctor: "Dr K Bhattacharya",
    case_type: "Shoulder",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 95000,
    payment_mode: "NEFT",
    payment_date: "2026-11-09",
    items: [
      { product: "Healicoil Regenesorb 5.5mm", manufacturer: "Smith & Nephew", qty: 3, amount: 78000 },
      { product: "Footprint Ultra PK Anchor", manufacturer: "Smith & Nephew", qty: 2, amount: 52000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/028",
    invoice_date: "2026-10-12",
    division: "Arthroscopy",
    institute: "Helios Medical",
    doctor: "Dr A Kar",
    case_type: "Meniscus",
    sales_rep: "Subhajit Bose",
    cr_note: 3500,
    paid_amount: 60000,
    payment_mode: "NEFT",
    payment_date: "2026-11-15",
    items: [
      { product: "Fast-Fix 360 Meniscal Repair", manufacturer: "Smith & Nephew", qty: 3, amount: 61500 },
      { product: "EndoButton CL Ultra", manufacturer: "Smith & Nephew", qty: 1, amount: 26000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/029",
    invoice_date: "2026-10-20",
    division: "Bonesurg",
    institute: "AMRI Dhakuria",
    doctor: "Dr T Dasgupta",
    case_type: "Trauma",
    sales_rep: "Anirban Das",
    cr_note: 0,
    paid_amount: 42000,
    payment_mode: "Credit",
    payment_date: null,
    items: [
      { product: "DHS Barrel Plate System", manufacturer: "MJ Surgical", qty: 2, amount: 40000 },
      { product: "Bipolar Hip Prosthesis", manufacturer: "Local", qty: 1, amount: 32000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/030",
    invoice_date: "2026-10-27",
    division: "Arthroscopy",
    institute: "CMRI",
    doctor: "Dr S Pal",
    case_type: "REGENETEN",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 112000,
    payment_mode: "NEFT",
    payment_date: "2026-11-24",
    items: [
      { product: "Regeneten Bioinductive Implant Kit", manufacturer: "Smith & Nephew", qty: 1, amount: 112000 },
      { product: "Healicoil PK 4.5mm", manufacturer: "Smith & Nephew", qty: 2, amount: 46000 },
    ],
  },

  // NOVEMBER & DECEMBER 2026 (Current Quarter)
  {
    invoice_no: "EMS/26-27/031",
    invoice_date: "2026-11-08",
    division: "Arthroscopy",
    institute: "Fortis Hospital",
    doctor: "Dr K Nag",
    case_type: "ACL",
    sales_rep: "Subhajit Bose",
    cr_note: 0,
    paid_amount: 50000,
    payment_mode: "Cheque",
    payment_date: "2026-12-01",
    items: [
      { product: "UltraButton Adjustable Fixation", manufacturer: "Smith & Nephew", qty: 1, amount: 38000 },
      { product: "Biosure Regenesorb Interference Screw", manufacturer: "Smith & Nephew", qty: 2, amount: 56000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/032",
    invoice_date: "2026-11-19",
    division: "NPWT",
    institute: "Apollo Hospital",
    doctor: "Dr A Roy",
    case_type: "NPWT Wound Care",
    sales_rep: "Priya Sharma",
    cr_note: 0,
    paid_amount: 0,
    payment_mode: "Credit",
    payment_date: null,
    items: [
      { product: "PICO 7 Single Use NPWT System", manufacturer: "Smith & Nephew", qty: 3, amount: 51000 },
      { product: "RENASYS Foam Dressing Kit Large", manufacturer: "Smith & Nephew", qty: 4, amount: 20000 },
    ],
  },
  {
    invoice_no: "EMS/26-27/033",
    invoice_date: "2026-12-03",
    division: "Arthroscopy",
    institute: "AMRI Dhakuria",
    doctor: "Dr S Pal",
    case_type: "Shoulder",
    sales_rep: "Rahul Sen",
    cr_note: 0,
    paid_amount: 0,
    payment_mode: "Credit",
    payment_date: null,
    items: [
      { product: "Healicoil Regenesorb 4.5mm", manufacturer: "Smith & Nephew", qty: 3, amount: 69000 },
      { product: "Q-Fix All-Suture Anchor 1.8mm", manufacturer: "Smith & Nephew", qty: 2, amount: 48000 },
      { product: "Arthroscopy Tubing & Shaver Blade", manufacturer: "Local", qty: 2, amount: 12000 },
    ],
  },
];

export function getSeedMetaMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of CONFIG_SEEDS) {
    if (c.meta) {
      map.set(`${c.category}::${c.name.trim().toLowerCase()}`, JSON.stringify(c.meta));
    }
  }
  return map;
}

export async function seedSampleData(): Promise<{
  seeded: boolean;
  invoicesAdded: number;
  configsAdded: number;
}> {
  const { count: existingInvCount, error: countErr } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true });

  if (countErr) {
    throw new Error(`Failed checking invoices count: ${countErr.message}`);
  }

  // Upsert missing config items first so dropdowns always have standardized entries
  const { data: existingCfg, error: cfgReadErr } = await supabase
    .from("config_items")
    .select("category, normalized_name");

  if (cfgReadErr) {
    throw new Error(`Failed reading config_items: ${cfgReadErr.message}`);
  }

  const existingCfgSet = new Set(
    (existingCfg ?? []).map((r) => `${r.category}::${String(r.normalized_name || "").toLowerCase()}`)
  );

  const missingCfg = CONFIG_SEEDS.filter(
    (item) => !existingCfgSet.has(`${item.category}::${item.name.trim().toLowerCase()}`)
  ).map((item) => ({
    category: item.category,
    name: item.name.trim(),
    is_archived: false,
  }));

  let configsAdded = 0;
  if (missingCfg.length > 0) {
    const { error: cfgInsErr } = await supabase.from("config_items").insert(missingCfg);
    if (cfgInsErr) {
      throw new Error(`Failed seeding config_items: ${cfgInsErr.message}`);
    }
    configsAdded = missingCfg.length;
  }

  if ((existingInvCount ?? 0) > 0) {
    globalForSeed.__emsurgSeedDone = true;
    return { seeded: false, invoicesAdded: 0, configsAdded };
  }

  // Insert all seed invoices
  const invoiceRows = INVOICE_SEEDS.map((inv) => {
    const { financialMonth } = deriveFinancialMonth(inv.invoice_date);
    const baseAmount = inv.items.reduce((acc, it) => acc + it.amount, 0);
    const netTotal = Math.max(0, baseAmount - inv.cr_note);
    const paidAmount = Math.min(netTotal, inv.paid_amount);

    return {
      invoice_no: inv.invoice_no,
      invoice_date: inv.invoice_date,
      financial_month: financialMonth,
      division: inv.division,
      institute_name: inv.institute,
      doctor_name: inv.doctor,
      case_type: inv.case_type,
      sales_rep: inv.sales_rep,
      base_amount: baseAmount,
      cr_note: inv.cr_note,
      paid_amount: paidAmount,
      payment_mode: inv.payment_mode,
      payment_date: inv.payment_date,
    };
  });

  const { data: insertedInvoices, error: invInsErr } = await supabase
    .from("invoices")
    .insert(invoiceRows)
    .select("id, invoice_no, invoice_date, paid_amount, pending_due, payment_mode, payment_date");

  if (invInsErr || !insertedInvoices) {
    throw new Error(`Failed seeding invoices: ${invInsErr?.message || "Unknown error"}`);
  }

  const byInvNo = new Map(insertedInvoices.map((r) => [r.invoice_no, r]));
  const itemRows: {
    invoice_id: string;
    product_name: string;
    manufacturer: string;
    qty: number;
    amount: number;
  }[] = [];
  const paymentRows: {
    invoice_id: string;
    payment_date: string;
    amount: number;
    payment_mode: PaymentMode;
    notes: string;
  }[] = [];

  for (const inv of INVOICE_SEEDS) {
    const inserted = byInvNo.get(inv.invoice_no);
    if (!inserted) continue;

    for (const line of inv.items) {
      itemRows.push({
        invoice_id: inserted.id,
        product_name: line.product,
        manufacturer: line.manufacturer,
        qty: line.qty,
        amount: line.amount,
      });
    }

    if (Number(inserted.paid_amount) > 0) {
      paymentRows.push({
        invoice_id: inserted.id,
        payment_date: inv.payment_date ?? inv.invoice_date,
        amount: Number(inserted.paid_amount),
        payment_mode: inv.payment_mode,
        notes:
          Number(inserted.pending_due) === 0
            ? `Full settlement (${inv.invoice_no})`
            : `Partial payment received (${inv.invoice_no})`,
      });
    }
  }

  if (itemRows.length > 0) {
    const { error: itemErr } = await supabase.from("invoice_items").insert(itemRows);
    if (itemErr) {
      throw new Error(`Failed seeding invoice_items: ${itemErr.message}`);
    }
  }

  if (paymentRows.length > 0) {
    const { error: payErr } = await supabase.from("invoice_payments").insert(paymentRows);
    if (payErr) {
      throw new Error(`Failed seeding invoice_payments: ${payErr.message}`);
    }
  }

  globalForSeed.__emsurgSeedDone = true;
  return { seeded: true, invoicesAdded: insertedInvoices.length, configsAdded };
}

export async function ensureSeeded(): Promise<void> {
  if (globalForSeed.__emsurgSeedDone) return;
  if (!globalForSeed.__emsurgSeedPromise) {
    globalForSeed.__emsurgSeedPromise = seedSampleData()
      .then(() => {
        globalForSeed.__emsurgSeedDone = true;
      })
      .finally(() => {
        globalForSeed.__emsurgSeedPromise = undefined;
      });
  }
  await globalForSeed.__emsurgSeedPromise;
}

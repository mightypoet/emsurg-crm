export type DivisionName =
  | "Arthroscopy"
  | "Bonesurg"
  | "NPWT"
  | "Dialysis"
  | "MDL"
  | "Spine"
  | "Others";

export type ConfigCategory =
  | "institute"
  | "doctor"
  | "product"
  | "manufacturer"
  | "case_type"
  | "sales_rep";

export type PaymentMode = "NEFT" | "Cheque" | "Cash" | "UPI" | "Credit" | "Tally Reconciled";

export type DoctorPayoutStatus = "pending" | "paid" | "na";

export interface ConfigItem {
  id: string;
  category: ConfigCategory;
  name: string;
  normalized_name?: string;
  is_archived: boolean;
  is_active: number; // 1 when active, 0 when archived (UI convenience)
  meta?: string | null;
  created_at: string;
}

export interface InvoiceItemRecord {
  id?: string;
  invoice_id?: string;
  product_name: string;
  manufacturer: string;
  manufacturer_name?: string;
  qty: number;
  amount: number;
  created_at?: string;
}

export interface InvoicePaymentRecord {
  id: string;
  invoice_id: string;
  payment_date: string;
  amount: number;
  payment_mode: PaymentMode;
  notes: string | null;
  created_at: string;
}

export interface InvoiceRecord {
  id: string;
  invoice_no: string;
  invoice_date: string;
  financial_month: string;
  month_key: string;
  division: DivisionName;
  institute_id: string;
  institute_name: string;
  doctor_id: string;
  doctor_name: string;
  case_type_id: string;
  case_type: string;
  case_type_name: string;
  sales_rep_id: string;
  sales_rep: string;
  sales_rep_name: string;
  base_amount: number;
  cr_note: number;
  net_total: number;
  paid_amount: number;
  pending_due: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout: number;
  doctor_payout_status: DoctorPayoutStatus;
  notes?: string | null;
  items: InvoiceItemRecord[];
  payments?: InvoicePaymentRecord[];
  total_qty?: number;
  created_at: string;
}

export interface InvoiceInput {
  invoice_no: string;
  invoice_date: string;
  division: DivisionName;
  institute_name: string;
  doctor_name: string;
  case_type: string;
  sales_rep: string;
  cr_note: number;
  paid_amount: number;
  payment_mode: PaymentMode;
  payment_date: string | null;
  doctor_payout?: number;
  doctor_payout_status?: DoctorPayoutStatus;
  items: {
    product_name: string;
    manufacturer: string;
    qty: number;
    amount: number;
  }[];
}

export interface MonthlyMetric {
  monthKey: string;
  financialMonth: string;
  shortLabel: string;
  invoiceCount: number;
  unitsSold: number;
  baseAmount: number;
  crNote: number;
  billed: number;
  collected: number;
  due: number;
  doctorPayout: number;
  efficiency: number;
}

export interface TallyDebtorLedger {
  id: string;
  period_label: string;
  zone_group: string;
  tally_party_name: string;
  crm_institute_name: string | null;
  opening_balance: number;
  debit_billed: number;
  credit_collected: number;
  closing_balance: number;
  updated_at: string;
}

export interface PartyNameMapping {
  id: string;
  tally_party_name: string;
  crm_institute_name: string;
  created_at: string;
}

export interface DistributorDirectoryEntry {
  id: string;
  party_name: string;
  normalized_name?: string;
  party_type: string;
  division: string | null;
  zone: string | null;
  region: string | null;
  poc_name: string | null;
  poc_phone: string | null;
  credit_days: number;
  opening_balance_apr26: number;
  updated_at: string;
}

export type PartyLedgerVoucherType = "Opening Balance" | "Receipt" | "Credit Note";

export interface PartyLedgerEntryRecord {
  id: string;
  party_name: string;
  entry_date: string;
  voucher_type: PartyLedgerVoucherType;
  voucher_ref: string | null;
  narration: string | null;
  debit_amount: number;
  credit_amount: number;
  payment_mode: string | null;
  created_at: string;
}

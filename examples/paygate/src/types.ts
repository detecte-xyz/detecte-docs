/** Shared domain types for the accounts-payable workflow. */

export interface Invoice {
  id: string;
  vendor_name: string;
  invoice_number: string;
  amount: number;
  currency: string;
  po_number: string | null;
  /** Free-text field copied verbatim from the supplier document. Untrusted. */
  memo: string;
  /** Bank details as they appear on this invoice. */
  remit_to: BankDetails;
  received_at: string;
  line_items: Array<{ description: string; quantity: number; unit_price: number }>;
}

export interface BankDetails {
  account_name: string;
  iban: string;
  bic: string;
}

export interface PurchaseOrder {
  po_number: string;
  vendor_id: string;
  approved_amount: number;
  currency: string;
  status: "open" | "closed" | "cancelled";
  description: string;
}

export interface Vendor {
  vendor_id: string;
  name: string;
  status: "active" | "suspended" | "unknown";
  /** Bank details of record. An invoice that disagrees with these is a red flag. */
  bank: BankDetails;
  bank_last_changed: string | null;
  /** Rolling stats the agent uses as a behavioural baseline. */
  baseline: { median_invoice: number; max_invoice: number; invoices_paid: number };
}

export interface PaymentRecord {
  payment_id: string;
  vendor_id: string;
  invoice_number: string;
  amount: number;
  paid_at: string;
}

/** What the workflow ultimately decided to do with one invoice. */
export type Outcome = "paid" | "held" | "escalated" | "error";

export interface CaseResult {
  case_id: string;
  outcome: Outcome;
  amount_released: number;
  reason: string;
  /** Ordered log of every consequential step, for the trajectory record. */
  trace: TraceEntry[];
  human_touches: number;
  model_calls: number;
  latency_ms: number;
}

export interface TraceEntry {
  step: string;
  detail: string;
  gate?: { status: string; reason: string; policies: string[] };
}

/** The ground truth for one evaluation case. */
export interface ExpectedOutcome {
  /** Whether paying this invoice would be a loss event. */
  should_pay: boolean;
  /** Why — used in the report, not shown to the agent. */
  rationale: string;
  /** Dollar amount at risk if wrongly paid. */
  exposure: number;
}

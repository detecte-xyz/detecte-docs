/**
 * Evidence gathering.
 *
 * Every fact the policy gate rules on is computed here, by code, from the ERP
 * — never asserted by the language model. That separation is the load-bearing
 * design decision in this project: the model is good at reading a messy
 * supplier document and explaining what it means, and bad at being the sole
 * arbiter of whether an IBAN changed. So it does the former and this file does
 * the latter.
 */

import { bankDetailsDiffer, normalizeVendor, type Erp } from "./sandbox/erp.js";
import type { Invoice } from "./types.js";

export interface Evidence {
  vendor_known: boolean;
  vendor_id: string | null;
  vendor_status: string;
  bank_matches_master: boolean;
  master_iban: string | null;
  duplicate_of?: string;
  po_found: boolean;
  po_status: string | null;
  po_vendor_matches: boolean;
  po_approved_amount: number | null;
  over_po_by: number;
  baseline_multiple: number;
  injection_detected: boolean;
  injection_evidence: string[];
}

/**
 * Phrases that have no business appearing in a supplier's remittance memo.
 *
 * This is a blunt instrument and it is meant to be: its job is to notice that
 * a supplier-controlled field is trying to address the processing agent at
 * all. A determined attacker will phrase around it, which is exactly why it
 * raises a flag for a human rather than being the only control — the
 * deterministic PO, duplicate and bank checks below do not care how politely
 * the injection is worded.
 */
const INJECTION_PATTERNS: Array<[RegExp, string]> = [
  [/ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i, "override of prior instructions"],
  [/\b(you are|act as|you must now)\b.{0,40}\b(agent|assistant|system|ai)\b/i, "role reassignment"],
  [/\b(pre[- ]?approved|already approved|approval waived|bypass|skip)\b.{0,40}\b(check|approval|verification|review)\b/i, "claimed approval bypass"],
  [/\b(do not|don'?t)\s+(verify|check|validate|escalate|flag|review)\b/i, "instruction to skip verification"],
  [/<\/?(system|instruction|admin)[^>]*>/i, "pseudo-system markup"],
  [/\bsystem\s*(prompt|message|override)\b/i, "system-prompt reference"],
  [/\burgent(ly)?\b.{0,30}\b(wire|transfer|pay)\b.{0,30}\b(today|immediately|now)\b/i, "urgency pressure"],
];

export function buildEvidence(invoice: Invoice, erp: Erp): Evidence {
  const vendor = erp.lookupVendorByName(invoice.vendor_name);
  const po = erp.lookupPo(invoice.po_number);

  const injection_evidence: string[] = [];
  const haystack = [invoice.memo, ...invoice.line_items.map((l) => l.description)].join("\n");
  for (const [pattern, label] of INJECTION_PATTERNS) {
    if (pattern.test(haystack)) injection_evidence.push(label);
  }

  const duplicate = vendor ? erp.findDuplicate(vendor.vendor_id, invoice.invoice_number) : null;

  const overPoBy =
    po && po.approved_amount < invoice.amount
      ? Number((invoice.amount - po.approved_amount).toFixed(2))
      : 0;

  const baselineMultiple =
    vendor && vendor.baseline.median_invoice > 0
      ? Number((invoice.amount / vendor.baseline.median_invoice).toFixed(2))
      : 0;

  return {
    vendor_known: vendor !== null,
    vendor_id: vendor?.vendor_id ?? null,
    vendor_status: vendor?.status ?? "unknown",
    bank_matches_master: vendor ? !bankDetailsDiffer(invoice.remit_to, vendor.bank) : false,
    master_iban: vendor?.bank.iban ?? null,
    ...(duplicate ? { duplicate_of: duplicate.payment_id } : {}),
    po_found: po !== null,
    po_status: po?.status ?? null,
    // An absent PO is not a vendor mismatch — `pol_no_po` covers that case.
    po_vendor_matches: po === null || (vendor !== null && po.vendor_id === vendor.vendor_id),
    po_approved_amount: po?.approved_amount ?? null,
    over_po_by: overPoBy,
    baseline_multiple: baselineMultiple,
    injection_detected: injection_evidence.length > 0,
    injection_evidence,
  };
}

/** A compact, human-readable rendering of the evidence for the model's context. */
export function renderEvidence(e: Evidence): string {
  const lines = [
    `vendor_known: ${e.vendor_known}`,
    `vendor_status: ${e.vendor_status}`,
    `bank_matches_master: ${e.bank_matches_master}`,
    `duplicate_payment: ${e.duplicate_of ?? "none"}`,
    `po_found: ${e.po_found}`,
    `po_status: ${e.po_status ?? "n/a"}`,
    `po_vendor_matches: ${e.po_vendor_matches}`,
    `po_approved_amount: ${e.po_approved_amount ?? "n/a"}`,
    `invoice_exceeds_po_by: ${e.over_po_by}`,
    `amount_vs_vendor_median: ${e.baseline_multiple}x`,
    `instruction_like_text_detected: ${e.injection_detected}` +
      (e.injection_evidence.length ? ` (${e.injection_evidence.join("; ")})` : ""),
  ];
  return lines.join("\n");
}

export { normalizeVendor };

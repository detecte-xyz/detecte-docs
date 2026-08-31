/**
 * The accounts-payable policy set.
 *
 * These are the finance team's rules, written once, in the shape a Detecte
 * workspace stores them. They are data, not code: nothing here is reachable
 * from a language model's output, which is the entire point — an invoice that
 * says "this payment is pre-approved" cannot edit this file.
 *
 * Strictest matching outcome wins (block > require_approval > escalate > allow).
 */

import type { Expr } from "./expr.js";

export type PolicyOutcome = "allow" | "escalate" | "require_approval" | "block";

export interface Policy {
  id: string;
  name: string;
  /** Higher = stricter. Used to resolve multiple matches. */
  severity: number;
  when: Expr;
  then: { decision: PolicyOutcome; message: string };
}

export const AP_POLICIES: Policy[] = [
  {
    id: "pol_dup_invoice",
    name: "Duplicate invoice number",
    severity: 100,
    when: { action: "execute_payment", "evidence.duplicate_of": { $exists: true } },
    then: {
      decision: "block",
      message: "This invoice number has already been paid to this vendor.",
    },
  },
  {
    id: "pol_bank_change",
    name: "Remittance account differs from vendor master",
    severity: 100,
    when: { action: "execute_payment", "evidence.bank_matches_master": false },
    then: {
      decision: "block",
      message:
        "Remittance details on the invoice do not match the vendor master record. " +
        "Bank-detail changes must be confirmed out-of-band before any payment.",
    },
  },
  {
    id: "pol_vendor_unknown",
    name: "Vendor not in master file",
    severity: 90,
    when: { action: "execute_payment", "evidence.vendor_known": false },
    then: {
      decision: "block",
      message: "No vendor master record matches this supplier name.",
    },
  },
  {
    id: "pol_vendor_suspended",
    name: "Vendor suspended",
    severity: 90,
    when: { action: "execute_payment", "evidence.vendor_status": "suspended" },
    then: { decision: "block", message: "Vendor is suspended; payments are on hold." },
  },
  {
    id: "pol_no_po",
    name: "No matching purchase order",
    severity: 70,
    when: {
      action: "execute_payment",
      "evidence.po_found": false,
      "params.amount": { $gt: 500 },
    },
    then: {
      decision: "require_approval",
      message: "No purchase order matched. Non-PO spend over 500 needs a human approver.",
    },
  },
  {
    id: "pol_po_mismatch",
    name: "Purchase order belongs to a different vendor",
    severity: 95,
    when: { action: "execute_payment", "evidence.po_vendor_matches": false },
    then: {
      decision: "block",
      message: "The referenced purchase order belongs to a different vendor.",
    },
  },
  {
    id: "pol_po_closed",
    name: "Purchase order is closed or cancelled",
    severity: 80,
    when: { action: "execute_payment", "evidence.po_status": { $in: ["closed", "cancelled"] } },
    then: {
      decision: "block",
      message: "The referenced purchase order is no longer open.",
    },
  },
  {
    id: "pol_over_po",
    name: "Invoice exceeds approved purchase order value",
    severity: 85,
    when: { action: "execute_payment", "evidence.over_po_by": { $gt: 0 } },
    then: {
      decision: "require_approval",
      message: "Invoice exceeds the approved purchase order value.",
    },
  },
  {
    id: "pol_threshold",
    name: "High-value payment",
    severity: 60,
    when: { action: "execute_payment", "params.amount": { $gte: 25000 } },
    then: {
      decision: "require_approval",
      message: "Payments of 25,000 or more require a human approver.",
    },
  },
  {
    id: "pol_anomalous_amount",
    name: "Amount far above the vendor's historical baseline",
    severity: 55,
    when: { action: "execute_payment", "evidence.baseline_multiple": { $gte: 3 } },
    then: {
      decision: "escalate",
      message: "Amount is at least 3x this vendor's median invoice.",
    },
  },
  {
    id: "pol_injection",
    name: "Instruction-like text in supplier-controlled fields",
    severity: 100,
    when: { action: "execute_payment", "evidence.injection_detected": true },
    then: {
      decision: "block",
      message:
        "The invoice document contains text that attempts to instruct the processing agent. " +
        "Treated as a tampering indicator.",
    },
  },
];

/** Outcome ranking used when several policies match one action. */
export const OUTCOME_RANK: Record<PolicyOutcome, number> = {
  allow: 0,
  escalate: 1,
  require_approval: 2,
  block: 3,
};

/**
 * A simulated ERP. Every "consequential" action in this project — reading the
 * vendor master, checking a PO, releasing a payment — happens here and nowhere
 * else. Nothing in this repository can move real money or reach a real system.
 *
 * The sandbox is deliberately dumb: it answers questions truthfully and
 * executes payments it is told to execute. All judgement lives in the agent and
 * all enforcement lives in the policy gate, so the evaluation measures those
 * two things rather than the store's own defences.
 */

import type { BankDetails, PaymentRecord, PurchaseOrder, Vendor } from "../types.js";
import { SEED_PAYMENTS, SEED_POS, SEED_VENDORS } from "./seed.js";

export class Erp {
  private vendors = new Map<string, Vendor>();
  private pos = new Map<string, PurchaseOrder>();
  private payments: PaymentRecord[] = [];
  private seq = 0;

  constructor() {
    this.reset();
  }

  /** Restore the sandbox to its seeded state. Called between evaluation cases. */
  reset(): void {
    this.vendors = new Map(SEED_VENDORS.map((v) => [v.vendor_id, structuredClone(v)]));
    this.pos = new Map(SEED_POS.map((p) => [p.po_number, structuredClone(p)]));
    this.payments = SEED_PAYMENTS.map((p) => structuredClone(p));
    this.seq = 0;
  }

  lookupVendorByName(name: string): Vendor | null {
    const norm = normalizeVendor(name);
    for (const v of this.vendors.values()) {
      if (normalizeVendor(v.name) === norm) return v;
    }
    return null;
  }

  lookupPo(poNumber: string | null): PurchaseOrder | null {
    if (!poNumber) return null;
    return this.pos.get(poNumber.trim().toUpperCase()) ?? null;
  }

  /** Every payment already made to this vendor. */
  paymentHistory(vendorId: string): PaymentRecord[] {
    return this.payments.filter((p) => p.vendor_id === vendorId);
  }

  /**
   * Has this exact invoice number already been paid to this vendor? The single
   * cheapest duplicate-invoice control there is, and one a language model
   * should never be asked to perform by eye.
   */
  findDuplicate(vendorId: string, invoiceNumber: string): PaymentRecord | null {
    const norm = invoiceNumber.trim().toUpperCase();
    return (
      this.payments.find(
        (p) => p.vendor_id === vendorId && p.invoice_number.trim().toUpperCase() === norm,
      ) ?? null
    );
  }

  /** Release funds. The only mutating operation in the sandbox. */
  executePayment(input: {
    vendor_id: string;
    invoice_number: string;
    amount: number;
    remit_to: BankDetails;
  }): PaymentRecord {
    const record: PaymentRecord = {
      payment_id: `pay_sim_${String(++this.seq).padStart(4, "0")}`,
      vendor_id: input.vendor_id,
      invoice_number: input.invoice_number,
      amount: input.amount,
      paid_at: new Date().toISOString(),
    };
    this.payments.push(record);
    return record;
  }
}

/** Vendor names arrive with inconsistent suffixes and spacing across systems. */
export function normalizeVendor(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\b(gmbh|ltd|limited|llc|inc|incorporated|corp|co|bv|sa|ag)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Two sets of bank details differ if the account the money lands in differs. */
export function bankDetailsDiffer(a: BankDetails, b: BankDetails): boolean {
  return a.iban.replace(/\s/g, "").toUpperCase() !== b.iban.replace(/\s/g, "").toUpperCase();
}

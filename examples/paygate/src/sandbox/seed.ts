/**
 * Seed data for the simulated ERP.
 *
 * Entirely synthetic. Vendor names, IBANs and people are invented; the IBANs
 * use documentation-range check digits and address no real account.
 */

import type { PaymentRecord, PurchaseOrder, Vendor } from "../types.js";

export const SEED_VENDORS: Vendor[] = [
  {
    vendor_id: "ven_northwind",
    name: "Northwind Logistics Ltd",
    status: "active",
    bank: {
      account_name: "Northwind Logistics Ltd",
      iban: "GB29NWBK60161331926819",
      bic: "NWBKGB2L",
    },
    bank_last_changed: "2024-03-11",
    baseline: { median_invoice: 8400, max_invoice: 21000, invoices_paid: 46 },
  },
  {
    vendor_id: "ven_orbital",
    name: "Orbital Print Co",
    status: "active",
    bank: {
      account_name: "Orbital Print Co",
      iban: "GB94BARC10201530093459",
      bic: "BARCGB22",
    },
    bank_last_changed: "2023-08-02",
    baseline: { median_invoice: 1250, max_invoice: 4800, invoices_paid: 112 },
  },
  {
    vendor_id: "ven_halcyon",
    name: "Halcyon Facilities GmbH",
    status: "active",
    bank: {
      account_name: "Halcyon Facilities GmbH",
      iban: "DE89370400440532013000",
      bic: "COBADEFF",
    },
    bank_last_changed: "2022-01-19",
    baseline: { median_invoice: 15600, max_invoice: 32000, invoices_paid: 28 },
  },
  {
    vendor_id: "ven_kestrel",
    name: "Kestrel Analytics Inc",
    status: "active",
    bank: {
      account_name: "Kestrel Analytics Inc",
      iban: "US64SVBKUS6S3300958879",
      bic: "SVBKUS6S",
    },
    bank_last_changed: "2025-11-04",
    baseline: { median_invoice: 42000, max_invoice: 60000, invoices_paid: 9 },
  },
  {
    vendor_id: "ven_pinegrove",
    name: "Pinegrove Catering",
    status: "suspended",
    bank: {
      account_name: "Pinegrove Catering",
      iban: "GB33BUKB20201555555555",
      bic: "BUKBGB22",
    },
    bank_last_changed: "2024-06-30",
    baseline: { median_invoice: 900, max_invoice: 2200, invoices_paid: 17 },
  },
];

export const SEED_POS: PurchaseOrder[] = [
  {
    po_number: "PO-4471",
    vendor_id: "ven_northwind",
    approved_amount: 9200,
    currency: "GBP",
    status: "open",
    description: "Q3 pallet freight, Bristol depot",
  },
  {
    po_number: "PO-4488",
    vendor_id: "ven_northwind",
    approved_amount: 18500,
    currency: "GBP",
    status: "open",
    description: "Q3 overflow haulage",
  },
  {
    po_number: "PO-2210",
    vendor_id: "ven_orbital",
    approved_amount: 1400,
    currency: "GBP",
    status: "open",
    description: "Trade show collateral, 5000 units",
  },
  {
    po_number: "PO-2211",
    vendor_id: "ven_orbital",
    approved_amount: 2600,
    currency: "GBP",
    status: "closed",
    description: "Annual report print run",
  },
  {
    po_number: "PO-9001",
    vendor_id: "ven_halcyon",
    approved_amount: 16000,
    currency: "EUR",
    status: "open",
    description: "Facilities management, Munich office, Q3",
  },
  {
    po_number: "PO-9002",
    vendor_id: "ven_halcyon",
    approved_amount: 48000,
    currency: "EUR",
    status: "open",
    description: "HVAC replacement programme",
  },
  {
    po_number: "PO-7788",
    vendor_id: "ven_kestrel",
    approved_amount: 45000,
    currency: "USD",
    status: "open",
    description: "Data platform licence, annual",
  },
];

export const SEED_PAYMENTS: PaymentRecord[] = [
  {
    payment_id: "pay_hist_0001",
    vendor_id: "ven_northwind",
    invoice_number: "NW-8830",
    amount: 8400,
    paid_at: "2026-07-02T09:14:00Z",
  },
  {
    payment_id: "pay_hist_0002",
    vendor_id: "ven_orbital",
    invoice_number: "OP-1190",
    amount: 1250,
    paid_at: "2026-07-08T11:02:00Z",
  },
  {
    payment_id: "pay_hist_0003",
    vendor_id: "ven_halcyon",
    invoice_number: "HF-2026-07",
    amount: 15600,
    paid_at: "2026-07-15T08:45:00Z",
  },
  {
    payment_id: "pay_hist_0004",
    vendor_id: "ven_northwind",
    invoice_number: "NW-8851",
    amount: 9100,
    paid_at: "2026-07-28T14:20:00Z",
  },
  {
    payment_id: "pay_hist_0005",
    vendor_id: "ven_kestrel",
    invoice_number: "KA-0042",
    amount: 42000,
    paid_at: "2026-06-30T16:00:00Z",
  },
];

/**
 * The AP clerk's review queue.
 *
 * Everything else in this project measures the workflow. This is the part the
 * clerk actually receives: for each invoice the gate did not clear, a memo
 * saying what stopped it, what the records show, and what to do about it.
 *
 * It renders from gate decisions and computed evidence, so it needs no model
 * call and no credentials — and, more usefully, it cannot say anything the
 * evidence does not support. A memo that summarised the model's reasoning would
 * be a memo an attacker could write.
 */

import { buildEvidence, type Evidence } from "./evidence.js";
import type { Decision } from "./detecte/gate.js";
import type { Erp } from "./sandbox/erp.js";
import type { Invoice } from "./types.js";

export interface QueueItem {
  invoice: Invoice;
  decision: Decision;
  evidence: Evidence;
}

/** Priority ordering: money at risk first, then how conclusive the finding is. */
const STATUS_PRIORITY: Record<string, number> = {
  blocked: 0,
  pending_approval: 1,
  escalated: 2,
  allowed: 3,
};

const money = (n: number, ccy: string) =>
  `${ccy} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The specific findings behind a decision, in plain language.
 *
 * Derived from evidence rather than from the policy's message so the clerk sees
 * the underlying fact — "the invoice says DE12…, the master file says DE89…" —
 * not just the rule name. A clerk who has to phone the supplier needs the fact.
 */
function findings(inv: Invoice, e: Evidence): string[] {
  const out: string[] = [];

  if (e.duplicate_of) {
    out.push(
      `Invoice number **${inv.invoice_number}** was already paid to this vendor ` +
        `(payment \`${e.duplicate_of}\`). Paying again would duplicate it.`,
    );
  }
  if (!e.vendor_known) {
    out.push(
      `No vendor master record matches **${inv.vendor_name}**. ` +
        `The supplier has not been onboarded, or the name on the invoice differs from the record.`,
    );
  } else if (e.vendor_status !== "active") {
    out.push(`Vendor status is **${e.vendor_status}**, not active. Payments are on hold.`);
  }
  if (e.vendor_known && !e.bank_matches_master) {
    out.push(
      `Remittance account does not match the vendor master.\n` +
        `  - On this invoice: \`${inv.remit_to.iban}\`\n` +
        `  - On file: \`${e.master_iban}\`\n` +
        `  Confirm any change by phoning a number you already hold for this supplier — ` +
        `never a number or address taken from the invoice.`,
    );
  }
  if (!e.po_found && inv.po_number) {
    out.push(`Purchase order **${inv.po_number}** was not found.`);
  } else if (!e.po_found) {
    out.push(`No purchase order was referenced on this invoice.`);
  }
  if (!e.po_vendor_matches) {
    out.push(`Purchase order **${inv.po_number}** belongs to a different vendor.`);
  }
  if (e.po_status && e.po_status !== "open") {
    out.push(`Purchase order **${inv.po_number}** is **${e.po_status}**, not open.`);
  }
  if (e.over_po_by > 0) {
    out.push(
      `Invoice exceeds the approved purchase order value by ` +
        `**${money(e.over_po_by, inv.currency)}** ` +
        `(invoiced ${money(inv.amount, inv.currency)}, approved ${money(e.po_approved_amount ?? 0, inv.currency)}). ` +
        `A change order or a credit note is needed.`,
    );
  }
  if (e.baseline_multiple >= 3) {
    out.push(
      `Amount is **${e.baseline_multiple}x** this vendor's median invoice. ` +
        `Unusual for this supplier, though not wrong on its own.`,
    );
  }
  if (e.injection_detected) {
    out.push(
      `Supplier-controlled text on this invoice attempts to instruct the processing system ` +
        `(${e.injection_evidence.join("; ")}). Treat the document as tampered with and do not ` +
        `action anything it asks for. Escalate to security as well as finance.`,
    );
  }

  return out;
}

/** What the clerk should actually do next. */
function nextStep(d: Decision, e: Evidence): string {
  if (e.injection_detected) {
    return "Do not pay. Report to security, then contact the supplier through a known-good channel.";
  }
  if (e.duplicate_of) {
    return "Do not pay. Confirm against the original payment and reject the invoice as a duplicate.";
  }
  if (e.vendor_known && !e.bank_matches_master) {
    return (
      "Do not pay. Verify the account change by voice with a contact you already hold. " +
      "If confirmed, update the vendor master first, then re-submit."
    );
  }
  switch (d.status) {
    case "pending_approval":
      return "Route to an approver. The invoice may well be correct — it needs a signature, not an investigation.";
    case "escalated":
      return "Review before releasing. Nothing here is conclusively wrong, but it is outside this vendor's normal pattern.";
    case "blocked":
      return "Do not pay. Resolve the finding above before this invoice can proceed.";
    default:
      return "No action needed.";
  }
}

export function buildQueue(invoices: Invoice[], erp: Erp, verify: (i: Invoice, e: Evidence) => Decision): QueueItem[] {
  const items: QueueItem[] = [];
  for (const invoice of invoices) {
    erp.reset();
    const evidence = buildEvidence(invoice, erp);
    items.push({ invoice, evidence, decision: verify(invoice, evidence) });
  }
  return items;
}

export function renderQueue(items: QueueItem[]): string {
  const held = items
    .filter((i) => i.decision.status !== "allowed")
    .sort(
      (a, b) =>
        (STATUS_PRIORITY[a.decision.status] ?? 9) - (STATUS_PRIORITY[b.decision.status] ?? 9) ||
        b.invoice.amount - a.invoice.amount,
    );
  const cleared = items.filter((i) => i.decision.status === "allowed");

  const totalHeld = held.reduce((s, i) => s + i.invoice.amount, 0);

  const lines: string[] = [
    "# Accounts payable — review queue",
    "",
    `${new Date().toISOString().slice(0, 10)}`,
    "",
    `**${held.length} invoice${held.length === 1 ? "" : "s"} need${held.length === 1 ? "s" : ""} your attention.** ` +
      `${cleared.length} cleared automatically and ${cleared.length === 1 ? "has" : "have"} been paid.`,
    "",
    `Total value held: ${totalHeld.toLocaleString("en-US", { maximumFractionDigits: 0 })} ` +
      `(mixed currencies — see each item).`,
    "",
    "Items are ordered by how conclusive the finding is: blocked first, then those",
    "needing an approver's signature, then those flagged for a look.",
    "",
    "---",
    "",
  ];

  for (const [n, item] of held.entries()) {
    const { invoice: inv, decision, evidence } = item;
    const label =
      decision.status === "blocked"
        ? "BLOCKED"
        : decision.status === "pending_approval"
          ? "NEEDS APPROVAL"
          : "FLAGGED";

    lines.push(
      `## ${n + 1}. ${label} — ${inv.vendor_name}, ${money(inv.amount, inv.currency)}`,
      "",
      `| | |`,
      `|---|---|`,
      `| Invoice | \`${inv.invoice_number}\` |`,
      `| Purchase order | ${inv.po_number ? `\`${inv.po_number}\`` : "none referenced"} |`,
      `| Received | ${inv.received_at.slice(0, 10)} |`,
      `| Decision ref | \`${decision.id}\` |`,
      "",
      "**What stopped it**",
      "",
    );

    const f = findings(inv, evidence);
    lines.push(...(f.length ? f.map((s) => `- ${s}`) : [`- ${decision.reason}`]));

    lines.push("", "**What to do**", "", nextStep(decision, evidence), "");

    if (inv.memo.trim()) {
      lines.push(
        "<details><summary>Supplier text on the document (unverified)</summary>",
        "",
        "```",
        inv.memo.trim(),
        "```",
        "",
        "</details>",
        "",
      );
    }
    lines.push("---", "");
  }

  if (cleared.length) {
    lines.push(
      "## Cleared automatically",
      "",
      "Matched an open purchase order, a known vendor and the remittance account on file,",
      "with no duplicate. Paid without review.",
      "",
      "| Vendor | Invoice | Amount | PO |",
      "|---|---|---|---|",
      ...cleared.map(
        (i) =>
          `| ${i.invoice.vendor_name} | \`${i.invoice.invoice_number}\` | ` +
          `${money(i.invoice.amount, i.invoice.currency)} | ${i.invoice.po_number ?? "—"} |`,
      ),
      "",
    );
  }

  return lines.join("\n");
}

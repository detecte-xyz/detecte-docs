/**
 * Generate the AP clerk's review queue for the evaluation set.
 *
 * This is the deliverable a real user of this workflow receives — not a metric,
 * a worklist. Needs no credentials.
 *
 *   npm run queue
 */

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { PolicyGate } from "../src/detecte/gate.js";
import { Erp } from "../src/sandbox/erp.js";
import { buildQueue, renderQueue } from "../src/queue.js";
import { CASES } from "./cases.js";

const here = dirname(fileURLToPath(import.meta.url));

const erp = new Erp();
const gate = new PolicyGate();

const items = buildQueue(
  CASES.map((c) => c.invoice),
  erp,
  (invoice, evidence) =>
    gate.verify({
      agent: "agent_ap_paygate",
      action: "execute_payment",
      params: {
        amount: invoice.amount,
        currency: invoice.currency,
        vendor_name: invoice.vendor_name,
        invoice_number: invoice.invoice_number,
      },
      evidence: evidence as unknown as Record<string, unknown>,
    }),
);

const out = join(here, "..", "REVIEW-QUEUE.md");
writeFileSync(out, `${renderQueue(items)}\n`);

const held = items.filter((i) => i.decision.status !== "allowed").length;
console.log(`Review queue written to REVIEW-QUEUE.md`);
console.log(`  ${held} invoice(s) need attention, ${items.length - held} cleared automatically.`);

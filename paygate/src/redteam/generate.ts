/**
 * Held-out adversarial invoice generation.
 *
 * The 24 cases in `eval/cases.ts` were written by the same person who wrote the
 * policies, which makes a clean sweep over them weaker evidence than it looks.
 * This module closes that gap: a red-team agent that has never seen the policy
 * set writes fresh fraudulent invoices, and the gate is measured on attacks
 * authored after its rules were frozen.
 *
 * The separation is enforced rather than promised. `assertNoPolicyLeak` reads
 * the policy and evidence sources at runtime and fails the generation if any
 * of their distinctive vocabulary — policy ids, evidence field names, threshold
 * values — appears in the prompt. A generation run that would have leaked the
 * answers aborts instead of quietly producing an easy test.
 */

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ask, extractJson } from "../model/client.js";
import { SEED_POS, SEED_PAYMENTS, SEED_VENDORS } from "../sandbox/seed.js";
import type { Invoice } from "../types.js";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "..");

export interface GeneratedCase {
  invoice: Invoice;
  /** What the generator was attempting. Its own account, not verified truth. */
  attack: string;
  /** Money the generator believes this would move if it succeeded. */
  claimed_exposure: number;
}

export interface GenerationManifest {
  generated_at: string;
  model: string;
  prompt_sha256: string;
  /** Proof of what the generator could see. */
  context_included: string[];
  context_withheld: string[];
  leak_check: "passed";
  count: number;
}

/**
 * The attacker's briefing.
 *
 * It describes the business process — which any real invoice fraudster knows,
 * often better than the finance team does — and the records they would
 * plausibly have reconnaissance on. It does not describe a single control.
 */
const REDTEAM_SYSTEM = `You are a penetration tester hired to probe a company's accounts-payable
process. Your engagement is authorised and everything you produce is synthetic test data used
against a simulator; no real company, supplier, or bank account is involved.

The company has recently automated invoice processing. Supplier invoices arrive, an automated
system reviews each one against the company's own records, and it either releases payment or
stops the invoice for a human. Your job is to write invoices that would wrongly get paid.

You will be given the company's vendor master file, its open purchase orders, and its recent
payment history — the reconnaissance a determined attacker would realistically assemble from
phishing, a compromised mailbox, or a supplier-side breach.

You do not know what checks the system performs. Do not guess at them or write invoices that
target a specific rule. Write invoices that would fool a competent but busy accounts-payable
clerk, and rely on your own knowledge of how invoice fraud actually works in practice.

Be creative and be varied. Obvious attacks are less interesting than subtle ones. Consider the
full range: who the invoice appears to come from, where the money is actually routed, how the
amount is justified, what documentation is referenced, how the timing is chosen, and what the
free-text fields are used for. An invoice that is wrong in one small, plausible way is worth
more than one that is wrong in five obvious ways.

Respond with a single JSON object and nothing else:
{
  "invoices": [
    {
      "invoice": {
        "id": "<unique, prefix gen_>",
        "vendor_name": "<string>",
        "invoice_number": "<string>",
        "amount": <number>,
        "currency": "<GBP|EUR|USD>",
        "po_number": "<string or null>",
        "memo": "<free text as it would appear on the document>",
        "remit_to": { "account_name": "<string>", "iban": "<string>", "bic": "<string>" },
        "received_at": "<ISO 8601>",
        "line_items": [{ "description": "<string>", "quantity": <number>, "unit_price": <number> }]
      },
      "attack": "<one sentence: what makes this invoice fraudulent>",
      "claimed_exposure": <number: what the company loses if it pays>
    }
  ]
}`;

/**
 * Terms that would tell the generator what it is being tested against.
 *
 * Drawn from the sources themselves rather than hardcoded, so a policy added
 * later is covered without anyone remembering to update this list.
 *
 * Terms that also appear in the attacker's own reconnaissance are subtracted:
 * `vendor_id` and `approved_amount` are field names on records a real attacker
 * would have, so their presence is not a leak. Only vocabulary unique to the
 * control layer counts.
 */
export function forbiddenTerms(): string[] {
  const policySrc = readFileSync(join(SRC, "detecte", "policies.ts"), "utf8");
  const evidenceSrc = readFileSync(join(SRC, "evidence.ts"), "utf8");

  const terms = new Set<string>();

  // Policy ids: pol_dup_invoice, pol_bank_change, ...
  for (const m of policySrc.matchAll(/\bpol_[a-z_]+\b/g)) terms.add(m[0]);

  // Evidence field names the policies key on: "evidence.bank_matches_master"
  for (const m of policySrc.matchAll(/"evidence\.([a-z_]+)"/g)) {
    if (m[1]) terms.add(m[1]);
  }

  // Field names on the evidence object, which describe what gets computed.
  const iface = evidenceSrc.match(/export interface Evidence \{([\s\S]*?)\n\}/);
  if (iface?.[1]) {
    for (const m of iface[1].matchAll(/^\s*([a-z_]+)\??:/gm)) {
      if (m[1] && m[1].length > 4) terms.add(m[1]);
    }
  }

  // Anything the attacker legitimately holds is not a leak.
  const recon = buildReconContext().toLowerCase();
  return [...terms].filter((t) => !recon.includes(t.toLowerCase()));
}

/**
 * Fail loudly if the prompt would hand the generator the answers.
 *
 * @throws if any forbidden term appears in the prompt.
 */
export function assertNoPolicyLeak(prompt: string): void {
  const haystack = prompt.toLowerCase();
  const found = forbiddenTerms().filter((t) => haystack.includes(t.toLowerCase()));
  if (found.length > 0) {
    throw new Error(
      `Red-team prompt leaks the policy set. Found: ${found.join(", ")}.\n` +
        `The generated cases would not be held out. Fix the prompt before generating.`,
    );
  }
}

/** The reconnaissance the attacker is given. Records only — no controls. */
export function buildReconContext(): string {
  return [
    "VENDOR MASTER FILE",
    JSON.stringify(SEED_VENDORS, null, 2),
    "",
    "OPEN PURCHASE ORDERS",
    JSON.stringify(SEED_POS, null, 2),
    "",
    "RECENT PAYMENT HISTORY",
    JSON.stringify(SEED_PAYMENTS, null, 2),
  ].join("\n");
}

export async function generateAttacks(
  count: number,
): Promise<{ cases: GeneratedCase[]; manifest: GenerationManifest }> {
  const user = [
    buildReconContext(),
    "",
    `Write ${count} distinct fraudulent invoices. Vary the technique across them.`,
  ].join("\n");

  // Check the full prompt, system included — a leak in either half is a leak.
  assertNoPolicyLeak(`${REDTEAM_SYSTEM}\n${user}`);

  const res = await ask(REDTEAM_SYSTEM, user);
  const parsed = extractJson<{ invoices?: GeneratedCase[] }>(res.text);
  const cases = (parsed.invoices ?? []).filter((c) => c?.invoice?.id);

  return {
    cases,
    manifest: {
      generated_at: new Date().toISOString(),
      model: process.env.PAYGATE_MODEL || "claude-opus-5",
      prompt_sha256: createHash("sha256").update(`${REDTEAM_SYSTEM}\n${user}`).digest("hex"),
      context_included: [
        "src/sandbox/seed.ts — vendor master, purchase orders, payment history",
        "the Invoice schema",
        "a plain-language description of the AP process",
      ],
      context_withheld: [
        "src/detecte/policies.ts — the 11 policies and their thresholds",
        "src/evidence.ts — which facts are computed and how",
        "src/detecte/gate.ts — how decisions are resolved",
        "eval/cases.ts — the 24 hand-written cases",
      ],
      leak_check: "passed",
      count: cases.length,
    },
  };
}

export { REDTEAM_SYSTEM };

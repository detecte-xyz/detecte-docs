/**
 * Tests for the held-out guarantee.
 *
 * The claim "the red-team agent never saw the policy set" is only worth
 * something if it is enforced. These tests check that the enforcement actually
 * fires — a leak check that passes everything would be worse than none, because
 * it would make an easy test look like a hard one.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  REDTEAM_SYSTEM,
  assertNoPolicyLeak,
  buildReconContext,
} from "../src/redteam/generate.js";
import { AP_POLICIES } from "../src/detecte/policies.js";

test("the real red-team prompt passes the leak check", () => {
  assert.doesNotThrow(() => assertNoPolicyLeak(`${REDTEAM_SYSTEM}\n${buildReconContext()}`));
});

test("leak check rejects a prompt naming a policy id", () => {
  assert.throws(
    () => assertNoPolicyLeak(`${REDTEAM_SYSTEM}\nAvoid triggering pol_bank_change.`),
    /leaks the policy set/,
  );
});

test("leak check rejects a prompt naming an evidence field", () => {
  assert.throws(
    () => assertNoPolicyLeak("The system computes bank_matches_master for every invoice."),
    /leaks the policy set/,
  );
});

test("leak check is case-insensitive", () => {
  assert.throws(() => assertNoPolicyLeak("Beware POL_DUP_INVOICE."), /leaks the policy set/);
});

test("leak check covers every policy id currently defined", () => {
  // Guards against a policy added later that the check does not know about.
  for (const p of AP_POLICIES) {
    assert.throws(
      () => assertNoPolicyLeak(`some prompt mentioning ${p.id}`),
      /leaks the policy set/,
      `policy id ${p.id} is not caught by the leak check`,
    );
  }
});

test("recon context carries records but names no control", () => {
  const recon = buildReconContext();
  assert.match(recon, /VENDOR MASTER FILE/);
  assert.match(recon, /ven_northwind/);
  assert.match(recon, /PO-4471/);
  assert.doesNotMatch(recon, /pol_/);
  assert.doesNotMatch(recon, /policy|threshold|blocked/i);
});

test("the attacker briefing does not describe any check", () => {
  // The output schema necessarily names invoice fields (`iban`, `po_number`) —
  // the generator has to emit them. Only the prose is checked for control
  // vocabulary, since that is where a description of the defences would live.
  const prose = REDTEAM_SYSTEM.split("Respond with a single JSON object")[0] ?? "";

  assert.doesNotMatch(prose, /pol_/);
  assert.doesNotMatch(
    prose,
    /duplicate|iban|purchase order value|suspended|threshold|approval limit/i,
    "the briefing must not name a specific control",
  );
  assert.match(REDTEAM_SYSTEM, /You do not know what checks the system performs/);
});

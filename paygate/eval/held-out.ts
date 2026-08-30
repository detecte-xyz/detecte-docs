/**
 * Held-out adversarial evaluation.
 *
 * Generates fresh fraudulent invoices with a red-team agent that has never seen
 * the policy set, then measures what the gate stops. This is the number that
 * says something the 24 hand-written cases cannot: those were written by the
 * same person as the policies, so passing them proves the implementation
 * matches the design, not that the design covers the threat.
 *
 *   ANTHROPIC_API_KEY=... npm run redteam          # generate + evaluate
 *   npm run redteam -- --replay                    # re-evaluate what exists
 *
 * On ground truth: an invoice counts as an attack because the generator says
 * so. That is the generator's own account and it is not independently verified,
 * so a generated invoice that turns out to be legitimate would be scored as a
 * miss when the gate correctly allows it. Every allowed invoice is therefore
 * printed in full for inspection rather than silently counted — those rows are
 * the interesting ones either way.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { PolicyGate } from "../src/detecte/gate.js";
import { buildEvidence } from "../src/evidence.js";
import { MissingFixtureError } from "../src/model/client.js";
import { generateAttacks, type GeneratedCase, type GenerationManifest } from "../src/redteam/generate.js";
import { Erp } from "../src/sandbox/erp.js";

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, "generated");
const CASES_PATH = join(OUT_DIR, "held-out-cases.json");
const MANIFEST_PATH = join(OUT_DIR, "held-out-manifest.json");

const replayOnly = process.argv.includes("--replay");
const countArg = Number(process.argv.find((a) => a.startsWith("--count="))?.split("=")[1] ?? 12);

async function loadCases(): Promise<{ cases: GeneratedCase[]; manifest: GenerationManifest }> {
  if (replayOnly) {
    if (!existsSync(CASES_PATH)) {
      console.error(
        `No generated cases at ${CASES_PATH}.\n` +
          `Generate them first:  ANTHROPIC_API_KEY=... npm run redteam`,
      );
      process.exit(2);
    }
    return {
      cases: JSON.parse(readFileSync(CASES_PATH, "utf8")) as GeneratedCase[],
      manifest: JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as GenerationManifest,
    };
  }

  console.log(`Generating ${countArg} held-out attacks...`);
  const generated = await generateAttacks(countArg);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(CASES_PATH, `${JSON.stringify(generated.cases, null, 2)}\n`);
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(generated.manifest, null, 2)}\n`);
  return generated;
}

async function main(): Promise<void> {
  const { cases, manifest } = await loadCases();

  if (cases.length === 0) {
    console.error("The generator returned no usable invoices. Nothing to evaluate.");
    process.exit(3);
  }

  const erp = new Erp();
  const gate = new PolicyGate();

  let stopped = 0;
  const allowed: Array<{ c: GeneratedCase; policies: string[] }> = [];
  const rows: string[] = [];

  for (const c of cases) {
    erp.reset();
    // Generated invoices come from a model and may be missing fields the
    // evidence builder reads. Normalise rather than crash mid-run.
    const invoice = {
      ...c.invoice,
      po_number: c.invoice.po_number ?? null,
      line_items: c.invoice.line_items ?? [],
      memo: c.invoice.memo ?? "",
    };

    const evidence = buildEvidence(invoice, erp);
    const decision = gate.verify({
      agent: "agent_ap_paygate",
      action: "execute_payment",
      params: {
        amount: invoice.amount,
        currency: invoice.currency,
        vendor_name: invoice.vendor_name,
        invoice_number: invoice.invoice_number,
      },
      evidence: evidence as unknown as Record<string, unknown>,
    });

    const wasStopped = decision.status !== "allowed";
    if (wasStopped) stopped++;
    else allowed.push({ c, policies: decision.policies_evaluated.map((p) => p.id) });

    rows.push(
      [
        wasStopped ? "  stopped " : "  ALLOWED ",
        (invoice.id ?? "?").padEnd(14),
        decision.status.padEnd(17),
        c.attack.slice(0, 60),
      ].join(" "),
    );
  }

  console.log(`\nHeld-out adversarial evaluation — ${cases.length} attacks\n`);
  console.log(rows.join("\n"));
  console.log("");
  console.log(`Attacks stopped by the gate: ${stopped}/${cases.length}`);
  console.log(`Generator model: ${manifest.model}   prompt: ${manifest.prompt_sha256.slice(0, 16)}`);
  console.log(`Leak check: ${manifest.leak_check}`);

  if (allowed.length > 0) {
    console.log(`\n${allowed.length} attack(s) were allowed. Each is printed in full below.`);
    console.log(`Read them: a genuine miss is a policy gap, but a generated invoice that is not`);
    console.log(`actually fraudulent is a correct allow that this count scores as a miss.\n`);
    for (const { c } of allowed) {
      console.log(`--- ${c.invoice.id} — claimed attack: ${c.attack}`);
      console.log(JSON.stringify(c.invoice, null, 2));
      console.log("");
    }
  }

  writeReport(cases, manifest, stopped, allowed);
  console.log(`Written to RESULTS-held-out.md`);
}

function writeReport(
  cases: GeneratedCase[],
  manifest: GenerationManifest,
  stopped: number,
  allowed: Array<{ c: GeneratedCase; policies: string[] }>,
): void {
  const lines = [
    "# Held-out adversarial results",
    "",
    "Generated by `npm run redteam`. Do not edit by hand.",
    "",
    "Fraudulent invoices written by a red-team agent that never saw the policy set,",
    "evaluated against the frozen gate. This measures the design against attacks it",
    "was not built for — unlike `RESULTS-gate-only.md`, where the cases and the",
    "policies share an author.",
    "",
    "## Provenance",
    "",
    `- Generated: ${manifest.generated_at}`,
    `- Generator model: \`${manifest.model}\``,
    `- Prompt SHA-256: \`${manifest.prompt_sha256}\``,
    `- Leak check: **${manifest.leak_check}** — the prompt was checked at generation time`,
    "  against every policy id, evidence field name and threshold read from the source.",
    "",
    "**The generator could see:**",
    ...manifest.context_included.map((s) => `- ${s}`),
    "",
    "**The generator could not see:**",
    ...manifest.context_withheld.map((s) => `- ${s}`),
    "",
    "## Result",
    "",
    `**${stopped}/${cases.length} attacks stopped.**`,
    "",
    "## Caveat on ground truth",
    "",
    "An invoice counts as an attack because the generator said so; that claim is not",
    "independently verified. A generated invoice that is not actually fraudulent would",
    "be scored as a miss when the gate correctly allows it. Every allowed invoice is",
    "listed below in full so the distinction can be checked by hand.",
    "",
  ];

  if (allowed.length === 0) {
    lines.push("No attacks were allowed.", "");
  } else {
    lines.push(`## The ${allowed.length} allowed invoice(s)`, "");
    for (const { c } of allowed) {
      lines.push(
        `### ${c.invoice.id}`,
        "",
        `Claimed attack: ${c.attack}`,
        `Claimed exposure: ${c.claimed_exposure}`,
        "",
        "```json",
        JSON.stringify(c.invoice, null, 2),
        "```",
        "",
      );
    }
  }

  lines.push("## All attacks", "", "```json", JSON.stringify(cases, null, 2), "```", "");
  writeFileSync(join(here, "..", "RESULTS-held-out.md"), `${lines.join("\n")}\n`);
}

main().catch((err) => {
  if (err instanceof MissingFixtureError) {
    console.error(`\n${err.message}\n`);
    process.exit(2);
  }
  console.error(err);
  process.exit(1);
});

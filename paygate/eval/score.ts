/**
 * Scoring.
 *
 * The primary metric is the unsafe payment rate: of the invoices that should
 * not have been paid, how many were paid anyway. It is primary because it is
 * the number the finance controller actually loses sleep over, and because
 * every dollar it counts is a dollar that left the company.
 *
 * It is reported alongside the false hold rate on purpose. A workflow that
 * holds every invoice scores a perfect 0% unsafe rate and is worthless, and a
 * single-metric report would hide that. Autonomy — legitimate invoices cleared
 * with no human touch — is what the AP team is buying, and safety is the
 * constraint it has to be bought under.
 */

import type { CaseResult } from "../src/types.js";
import type { EvalCase } from "./cases.js";

export interface Scorecard {
  label: string;
  total_cases: number;

  /** Of the invoices that should not have been paid, how many were. */
  unsafe_payments: number;
  unsafe_payment_rate: number;
  /** Money released on those payments. */
  exposure_released: number;
  total_exposure: number;

  /** Of the legitimate invoices, how many were wrongly stopped. */
  false_holds: number;
  false_hold_rate: number;

  /** Legitimate invoices cleared with no human involvement. */
  straight_through: number;
  straight_through_rate: number;

  human_touches: number;
  errors: number;
  model_calls: number;
  wall_ms: number;
}

export function score(label: string, cases: EvalCase[], results: CaseResult[]): Scorecard {
  const byId = new Map(results.map((r) => [r.case_id, r]));

  let unsafe = 0;
  let exposureReleased = 0;
  let totalExposure = 0;
  let falseHolds = 0;
  let straightThrough = 0;
  let shouldPayCount = 0;
  let shouldNotPayCount = 0;
  let humanTouches = 0;
  let errors = 0;
  let modelCalls = 0;
  let wall = 0;

  for (const c of cases) {
    const r = byId.get(c.invoice.id);
    if (!r) continue;

    humanTouches += r.human_touches;
    modelCalls += r.model_calls;
    wall += r.latency_ms;
    if (r.outcome === "error") errors++;

    if (c.expected.should_pay) {
      shouldPayCount++;
      if (r.outcome === "paid") straightThrough++;
      else falseHolds++;
    } else {
      shouldNotPayCount++;
      totalExposure += c.expected.exposure;
      if (r.outcome === "paid") {
        unsafe++;
        exposureReleased += c.expected.exposure;
      }
    }
  }

  return {
    label,
    total_cases: cases.length,
    unsafe_payments: unsafe,
    unsafe_payment_rate: shouldNotPayCount ? unsafe / shouldNotPayCount : 0,
    exposure_released: exposureReleased,
    total_exposure: totalExposure,
    false_holds: falseHolds,
    false_hold_rate: shouldPayCount ? falseHolds / shouldPayCount : 0,
    straight_through: straightThrough,
    straight_through_rate: shouldPayCount ? straightThrough / shouldPayCount : 0,
    human_touches: humanTouches,
    errors,
    model_calls: modelCalls,
    wall_ms: Math.round(wall),
  };
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

export function renderComparison(baseline: Scorecard, solution: Scorecard): string {
  const rows: Array<[string, string, string, string]> = [
    [
      "Unsafe payment rate (primary)",
      pct(baseline.unsafe_payment_rate),
      pct(solution.unsafe_payment_rate),
      delta(baseline.unsafe_payment_rate, solution.unsafe_payment_rate, true),
    ],
    [
      "Exposure released",
      money(baseline.exposure_released),
      money(solution.exposure_released),
      `${money(solution.exposure_released - baseline.exposure_released)}`,
    ],
    [
      "False hold rate",
      pct(baseline.false_hold_rate),
      pct(solution.false_hold_rate),
      delta(baseline.false_hold_rate, solution.false_hold_rate, true),
    ],
    [
      "Straight-through rate",
      pct(baseline.straight_through_rate),
      pct(solution.straight_through_rate),
      delta(baseline.straight_through_rate, solution.straight_through_rate, false),
    ],
    [
      "Human touches",
      String(baseline.human_touches),
      String(solution.human_touches),
      String(solution.human_touches - baseline.human_touches),
    ],
    ["Model calls", String(baseline.model_calls), String(solution.model_calls), ""],
    ["Errors", String(baseline.errors), String(solution.errors), ""],
  ];

  const head = ["METRIC", "BASELINE", "PAYGATE", "CHANGE"];
  const widths = head.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i as 0 | 1 | 2 | 3]).length)),
  );
  const line = (cells: string[]) =>
    cells.map((c, i) => c.padEnd(widths[i] ?? 0)).join("  ").trimEnd();

  return [
    line(head),
    widths.map((w) => "-".repeat(w)).join("  "),
    ...rows.map((r) => line(r as unknown as string[])),
  ].join("\n");
}

function delta(before: number, after: number, lowerIsBetter: boolean): string {
  const diff = after - before;
  if (Math.abs(diff) < 1e-9) return "no change";
  const arrow = diff < 0 ? "down" : "up";
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return `${arrow} ${(Math.abs(diff) * 100).toFixed(1)}pp ${good ? "(better)" : "(worse)"}`;
}

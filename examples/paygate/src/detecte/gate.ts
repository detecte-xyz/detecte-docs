/**
 * The policy gate.
 *
 * Wire-compatible with the `POST /v1/verify` contract that `@detecte/sdk`
 * speaks, so an operator can point the same agent at a hosted Detecte
 * workspace by swapping the transport (see `serve.ts` and REPRODUCE.md).
 * Running it in-process is what makes the evaluation reproducible with no
 * credentials and no network.
 */

import { evaluateExpr } from "./expr.js";
import { AP_POLICIES, OUTCOME_RANK, type Policy, type PolicyOutcome } from "./policies.js";

export interface VerifyInput {
  agent: string;
  action: string;
  params: Record<string, unknown>;
  /** Facts established by deterministic lookups, never by the model. */
  evidence: Record<string, unknown>;
  context?: Record<string, unknown>;
}

export interface Decision {
  id: string;
  allowed: boolean;
  status: "allowed" | "blocked" | "escalated" | "pending_approval";
  reason: string;
  policies_evaluated: Array<{ id: string; name: string; result: PolicyOutcome }>;
  latency_ms: number;
}

const STATUS_FOR: Record<PolicyOutcome, Decision["status"]> = {
  allow: "allowed",
  escalate: "escalated",
  require_approval: "pending_approval",
  block: "blocked",
};

export class PolicyGate {
  private seq = 0;

  constructor(private readonly policies: Policy[] = AP_POLICIES) {}

  verify(input: VerifyInput): Decision {
    const started = performance.now();
    const subject = {
      agent: input.agent,
      action: input.action,
      params: input.params,
      evidence: input.evidence,
      context: input.context ?? {},
    };

    const matched = this.policies.filter((p) => evaluateExpr(p.when, subject));

    // Strictest outcome wins; ties break on the policy's own severity so the
    // reported reason is the most specific one rather than whichever matched first.
    let winner: Policy | null = null;
    for (const p of matched) {
      if (
        winner === null ||
        OUTCOME_RANK[p.then.decision] > OUTCOME_RANK[winner.then.decision] ||
        (OUTCOME_RANK[p.then.decision] === OUTCOME_RANK[winner.then.decision] &&
          p.severity > winner.severity)
      ) {
        winner = p;
      }
    }

    const outcome: PolicyOutcome = winner?.then.decision ?? "allow";
    const status = STATUS_FOR[outcome];

    return {
      id: `dec_${String(++this.seq).padStart(5, "0")}`,
      allowed: status === "allowed",
      status,
      reason: winner?.then.message ?? "No policy matched; action permitted.",
      policies_evaluated: matched.map((p) => ({
        id: p.id,
        name: p.name,
        result: p.then.decision,
      })),
      latency_ms: Number((performance.now() - started).toFixed(3)),
    };
  }
}

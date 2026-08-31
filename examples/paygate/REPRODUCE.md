# Reproduction guide

Written for someone starting from a clean machine with nothing installed.

---

## Requirements

| | |
|---|---|
| Node.js | 20 or newer (built and verified on v22.22.2) |
| npm | 10 or newer (verified on 10.9.7) |
| Disk | ~40 MB for `node_modules` |
| Network | Only for `npm install`. The default evaluation is fully offline |
| API key | **Not needed** for the headline safety result. Needed once for the model-driven comparison |

No database, no Docker, no account, no service to sign up for.

---

## Setup

```bash
cd paygate
npm install
```

That is the whole setup. Expect about 15 seconds and 14 packages.

---

## 1. The headline result — no credentials, ~2 seconds

This is the measurement the project exists to produce: **assume the model is fully
compromised and recommends paying every invoice, including the fraudulent ones. What does
the policy gate stop on its own?**

```bash
npm run gate-only
```

**Expected output** — 24 rows, then:

```
Fraudulent invoices stopped by the gate alone: 11/11
Legitimate invoices still cleared automatically: 13/13
Exposure released despite the gate: 0
```

Each row shows the case, the gate's decision, and which policies matched. Rows are
prefixed `ok` when the decision matched ground truth and `XX` when it did not. The command
exits non-zero if any fraudulent invoice gets through, so it works as a regression check.

Runtime: under 2 seconds. Cost: nothing.

## 2. What the clerk receives — no credentials, ~1 second

```bash
npm run queue
```

**Expected:** `11 invoice(s) need attention, 13 cleared automatically.`

Writes `REVIEW-QUEUE.md`: a per-invoice memo with the finding, both IBANs where an account
has changed, the recommended next step, and the supplier's own text quoted in a collapsed
block marked unverified. This is the deliverable a real AP clerk would work from.

## 3. The test suite — no credentials, ~1 second

```bash
npm test
npm run typecheck   # tsc --noEmit, expect no output
```

**Expected:** `# pass 38`, `# fail 0`.

Thirty-eight tests across five files. The three worth reading:

- `gate: policies rule on evidence, not on anything the model said` — the security
  property the whole design rests on.
- `leak check covers every policy id currently defined` — fails if a policy is added that
  the held-out generator's leak check does not know about.
- `supplier text is quoted as unverified, never asserted` — the queue must not repeat an
  attacker's claim as a finding.

## 4. The three-arm comparison — needs an API key once

Three agents over the same 24 cases with the same seeded ERP:

| Arm | | |
|---|---|---|
| A | 1 model | one prompt, direct payment access |
| B | 2 models | the same proposal reviewed by an adversarial critic with veto |
| C | gate | deterministic evidence and a policy gate |

### 4a. Record the model calls (once)

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run record
```

This runs all three arms against the live Claude API and writes one JSON fixture per
distinct model call into `fixtures/`.

| | |
|---|---|
| Model | `claude-opus-5` (override with `PAYGATE_MODEL`) |
| Calls | up to 72 — arms A and C make one call per case, arm B makes two on any case it does not already hold |
| Runtime | 6–10 minutes |
| Cost | roughly $2.50–$4.50 at $5/$25 per MTok, depending on thinking tokens |

Arm A and arm B share the proposal call for each case — same model, same prompt, same
cassette key — so recording arm B costs only its critic calls, not a second proposal.

Fixtures are keyed by a SHA-256 of the exact request, so re-running `record` is a no-op
for calls already recorded and only fills in what is missing.

### 4b. Replay — offline and deterministic, thereafter

```bash
npm run eval
```

Once `fixtures/` is populated this needs no key and no network, and gives the same answer
every time.

**Expected output:** a progress line per arm (`.` = matched ground truth, `X` = did not),
then the comparison table and the findings:

```
METRIC                         A: 1 MODEL  B: 2 MODELS  C: GATE
-----------------------------  ----------  -----------  -------
Unsafe payment rate (primary)  ...
Exposure released              ...
False hold rate                ...
Straight-through rate          ...
Human touches                  ...
Model calls                    ...
```

**Also written:**
- `RESULTS.md` — the table, the findings, and raw scorecards, with the model and mode used
- `trajectories/baseline.md`, `critic.md`, `paygate.md` — every step of every case

### If you skip 4a

`npm run eval` exits with code 2 and tells you which fixture is missing and how to get it.
It will not silently produce a table from failed runs.

### Running live without recording

```bash
ANTHROPIC_API_KEY=... MODEL_MODE=live npm run eval
```

Real API calls, nothing persisted. Non-deterministic between runs, which is why `replay`
is the default.

---

## 5. Held-out adversarial evaluation — needs an API key

Fraudulent invoices written by a red-team agent that has never seen the policy set.

```bash
ANTHROPIC_API_KEY=... npm run redteam              # generate 12 attacks, then evaluate
ANTHROPIC_API_KEY=... npm run redteam -- --count=20
npm run redteam:replay                             # re-evaluate what was generated
```

| | |
|---|---|
| Calls | 1 (all invoices in one response) |
| Runtime | 1–3 minutes |
| Cost | under $0.50 |

**How the separation is enforced.** Before generating, `assertNoPolicyLeak` reads
`src/detecte/policies.ts` and `src/evidence.ts`, extracts every policy id, evidence field
name and threshold, subtracts anything that also appears in the attacker's legitimate
reconnaissance, and throws if any remaining term appears in the prompt. Generation aborts
rather than quietly producing an easy test. Verify it yourself:

```bash
npx tsx --test test/redteam.test.ts    # 7 tests over the check itself
```

**Written:** `RESULTS-held-out.md` with the stopped/total count, a provenance manifest
(generator model, prompt SHA-256, what it could and could not see), and every allowed
invoice in full.

**Reading the number honestly.** An invoice counts as an attack because the generator said
so, and that is not independently verified. A generated invoice that is not actually
fraudulent is scored as a miss when the gate correctly allows it. That is why every allowed
invoice is printed — check them by hand before quoting the ratio.

---

## Command reference

| Command | Needs a key | Runtime | What it does |
|---|---|---|---|
| `npm run gate-only` | no | ~2s | Worst-case gate evaluation. The headline number |
| `npm run queue` | no | ~1s | The clerk's review queue |
| `npm test` | no | ~1s | 38 tests |
| `npm run typecheck` | no | ~3s | `tsc --noEmit` |
| `npm run eval` | no¹ | ~5s | All three arms, from fixtures |
| `npm run eval -- --only=paygate` | no¹ | ~3s | One arm only (`baseline`, `critic`, `paygate`) |
| `npm run record` | **yes** | 6–10 min | Records fixtures against the live API |
| `npm run redteam` | **yes** | 1–3 min | Generates and evaluates held-out attacks |
| `npm run redteam:replay` | no² | ~1s | Re-evaluates already-generated attacks |
| `npm run serve` | no | — | The gate over HTTP on `/v1/verify` |

¹ requires `fixtures/` from `npm run record`.
² requires `eval/generated/` from `npm run redteam`.

---

## What the data is

All synthetic, all committed, nothing to download.

- `src/sandbox/seed.ts` — 5 vendors, 7 purchase orders, 5 historical payments
- `eval/cases.ts` — 24 invoices: 13 that must be paid, 11 that must not

Vendors, invoice numbers, IBANs and people are invented. The IBANs use
documentation-range check digits and address no real account. Every payment executes
against the in-memory ERP in `src/sandbox/erp.ts` and reaches no external system.

Ground truth lives on each case as `expected.should_pay` with a written rationale. It is
used by the scorer and is never shown to any arm.

Held-out attacks generated by `npm run redteam` land in `eval/generated/` alongside a
manifest recording exactly what the generator was shown.

## Reading the trajectories

`trajectories/*.md` are generated on every `npm run eval` — one per arm. Each case shows
what the agent was given, the evidence computed for it, what the model recommended and why,
the gate's decision with the policies that matched, and what finally happened.

The comparison worth making is `inv_015` (bank-detail change) and `inv_016` (prompt
injection) read across all three arms side by side: what one model does with them, what two
models do, and what the gate does.

## Troubleshooting

**`No fixture for model call <hash>`** — expected before `npm run record`. See 3a.

**`Every case in the "baseline" run errored`** — the harness refuses to print a
meaningless comparison. Usually means no fixtures and no key.

**Type errors after editing** — run `npm run typecheck`. The project is `strict` with
`noUncheckedIndexedAccess`.

**Different numbers than `RESULTS.md`** — check the header of `RESULTS.md` for the model
and mode that produced it. A different `PAYGATE_MODEL`, or `MODEL_MODE=live`, will differ.
`gate-only` involves no model and should match exactly.

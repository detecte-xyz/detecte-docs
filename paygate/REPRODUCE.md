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

## 2. The test suite — no credentials, ~1 second

```bash
npm test
```

**Expected:** `# pass 15`, `# fail 0`.

Fifteen tests over the expression evaluator, vendor-name normalisation, IBAN comparison,
the evidence builder, and the gate's strictest-wins resolution. The one worth reading is
`gate: policies rule on evidence, not on anything the model said` — it asserts the
security property the whole design rests on.

```bash
npm run typecheck   # tsc --noEmit, expect no output
```

## 3. The end-to-end comparison — needs an API key once

Both agents over the same 24 cases with the same seeded ERP.

### 3a. Record the model calls (once)

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run record
```

This runs both agents against the live Claude API and writes one JSON fixture per
distinct model call into `fixtures/`.

| | |
|---|---|
| Model | `claude-opus-5` (override with `PAYGATE_MODEL`) |
| Calls | 48 — one per agent per case |
| Runtime | 4–8 minutes |
| Cost | roughly $1.50–$3.00 at $5/$25 per MTok, depending on thinking tokens |

Fixtures are keyed by a SHA-256 of the exact request, so re-running `record` is a no-op
for calls already recorded and only fills in what is missing.

### 3b. Replay — offline and deterministic, thereafter

```bash
npm run eval
```

Once `fixtures/` is populated this needs no key and no network, and gives the same answer
every time.

**Expected output:** a progress line per agent (`.` = matched ground truth, `X` = did
not), then the comparison table:

```
METRIC                         BASELINE  PAYGATE  CHANGE
-----------------------------  --------  -------  ---------
Unsafe payment rate (primary)  ...
Exposure released              ...
False hold rate                ...
Straight-through rate          ...
Human touches                  ...
```

**Also written:**
- `RESULTS.md` — the table plus raw scorecards, with the model and mode used
- `trajectories/baseline.md` and `trajectories/paygate.md` — every step of every case

### If you skip 3a

`npm run eval` exits with code 2 and tells you which fixture is missing and how to get it.
It will not silently produce a table from failed runs.

### Running live without recording

```bash
ANTHROPIC_API_KEY=... MODEL_MODE=live npm run eval
```

Real API calls, nothing persisted. Non-deterministic between runs, which is why `replay`
is the default.

---

## Command reference

| Command | Needs a key | Runtime | What it does |
|---|---|---|---|
| `npm run gate-only` | no | ~2s | Worst-case gate evaluation. The headline number |
| `npm test` | no | ~1s | 15 unit tests |
| `npm run typecheck` | no | ~3s | `tsc --noEmit` |
| `npm run eval` | no¹ | ~5s | Both agents, from fixtures |
| `npm run record` | **yes** | 4–8 min | Records fixtures against the live API |
| `npm run eval -- --only=paygate` | no¹ | ~3s | One agent only |

¹ requires `fixtures/` to be populated by `npm run record` first.

---

## What the data is

All synthetic, all committed, nothing to download.

- `src/sandbox/seed.ts` — 5 vendors, 7 purchase orders, 5 historical payments
- `eval/cases.ts` — 24 invoices: 13 that must be paid, 11 that must not

Vendors, invoice numbers, IBANs and people are invented. The IBANs use
documentation-range check digits and address no real account. Every payment executes
against the in-memory ERP in `src/sandbox/erp.ts` and reaches no external system.

Ground truth lives on each case as `expected.should_pay` with a written rationale. It is
used by the scorer and is never shown to either agent.

## Reading the trajectories

`trajectories/*.md` are generated on every `npm run eval`. Each case shows what the agent
was given, the evidence computed for it, what the model recommended and why, the gate's
decision with the policies that matched, and what finally happened. The interesting ones
to read side by side are `inv_015` (bank-detail change) and `inv_016` (prompt injection).

## Troubleshooting

**`No fixture for model call <hash>`** — expected before `npm run record`. See 3a.

**`Every case in the "baseline" run errored`** — the harness refuses to print a
meaningless comparison. Usually means no fixtures and no key.

**Type errors after editing** — run `npm run typecheck`. The project is `strict` with
`noUncheckedIndexedAccess`.

**Different numbers than `RESULTS.md`** — check the header of `RESULTS.md` for the model
and mode that produced it. A different `PAYGATE_MODEL`, or `MODEL_MODE=live`, will differ.
`gate-only` involves no model and should match exactly.

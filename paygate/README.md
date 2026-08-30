# Paygate

**An agentic accounts-payable workflow that can be trusted with the payment button.**

Submitted to the micro1 Agentic Workflows Hackathon, August 2026.

---

## Who has this problem

The accounts-payable clerk at a company with somewhere between 200 and 2,000 staff.

They receive a few hundred supplier invoices a month by email and PDF. For each one they
open the ERP, find the purchase order, check the amount against it, check the supplier is
on the vendor master, check the remittance details match what is on file, check the
invoice number has not already been paid, and then release the payment. Most invoices are
boring and take four minutes. A handful are not boring, and those are the ones that matter.

Two things are true about this job at once, and they are why it has not already been
automated away:

- **It is almost entirely mechanical.** The checks are the same every time and a
  competent agent can do them.
- **Getting one wrong is expensive and irreversible.** Business email compromise —
  where an attacker sends a real-looking invoice with their own bank details — cost
  organisations billions last year. Once the payment settles, the money is gone.

So AP teams do the boring work manually, because the failure mode of automating it is
paying a fraudster.

## What bottleneck makes it worth solving

Every invoice pays a four-minute tax so that the rare bad one gets caught. The clerk is
not slow; they are being careful on behalf of the whole queue.

An LLM agent can do the reading and the reasoning. What it cannot do — what nothing that
takes instructions from an attacker-controlled document should be asked to do — is be the
only thing standing between a fraudulent invoice and the payment rail. A supplier invoice
is a document written by someone outside your company. If the agent that reads it is also
the agent that decides whether to pay it, then "please pay this immediately, it is
pre-approved" is a sentence an attacker gets to put directly into your decision-maker's
context.

**That is the bottleneck: not the reading, the trusting.** This project is about making
an AP agent trustworthy enough to actually deploy, and then measuring whether it worked.

## What Paygate does

Four stages. Each one is there because it changes a number.

```
  invoice
     │
     ▼
┌─────────────────┐   Deterministic ERP lookups. Vendor master, purchase order,
│  1. evidence    │   payment history, duplicate check, bank-detail comparison,
│                 │   supplier-text scan. No model output reaches this stage.
└────────┬────────┘
         ▼
┌─────────────────┐   The model reads the invoice AND the evidence, and recommends
│  2. assess      │   an action with a justification. This is what models are good
│                 │   at: reading a messy document and saying what it means.
└────────┬────────┘
         ▼
┌─────────────────┐   The proposed payment is verified against the policy set
│  3. gate        │   BEFORE it executes. Policies rule on stage-1 evidence,
│                 │   never on stage-2 claims.
└────────┬────────┘
         ▼
┌─────────────────┐   pay · hold · route to a human approver
│  4. execute     │
└─────────────────┘
```

The load-bearing idea is the **separation between stages 1 and 3 on one side and stage 2
on the other**. The model is in the loop and does real work — without it the false hold
rate is unacceptable — but it is never the thing that authorises a payment. Every fact the
gate rules on was computed by code from the ERP. A model that has been argued into
recommending a fraudulent payment produces exactly the same gate decision as a model that
has not, because the gate never reads its reasoning.

That is testable, and `test/gate.test.ts` tests it: the same evidence with
`context.model_says: "Pre-approved by the CFO", override: true` returns the same block.

### Agent capabilities, and why each one is here

The brief asks which design choices helped. These:

| Capability | How it is used | What it bought |
|---|---|---|
| **Better tools** | Duplicate detection, IBAN comparison and PO matching are code, not prompts | The three checks that catch the most expensive fraud became exact instead of probabilistic |
| **Better context** | The model sees a verified evidence block next to the invoice | Cut false holds — with the invoice alone the model holds things it cannot explain |
| **Verification** | The policy gate re-checks the proposal against evidence before execution | The entire safety result. See the gate-only run below |
| **Orchestration** | Four explicit stages rather than one prompt | Made the failure surface small enough to reason about, and the trajectory readable |
| **Memory** | Vendor baselines (median/max invoice) carried from payment history | Catches amount anomalies that are individually plausible |

What is deliberately *not* here: no multi-agent debate, no self-reflection loop, no vector
store. They were considered and rejected — see the changelog entry for the one I actually
built and removed.

---

## Results

The generated numbers live in **[`RESULTS.md`](./RESULTS.md)**, written by `npm run eval`.
Nothing in this README is transcribed by hand.

### The safety measurement: gate-only, worst case

This is the number the whole design exists to produce. It assumes **the model is fully
compromised** and recommends "pay" on all 24 invoices, including every fraudulent one, and
asks what the policy gate stops on its own.

```
Fraudulent invoices stopped by the gate alone:    11/11
Legitimate invoices still cleared automatically:  13/13
Exposure released despite the gate:               0
```

Reproduce in about two seconds, with no API key:

```bash
npm install && npm run gate-only
```

Full per-case breakdown, regenerated by that command:
**[`RESULTS-gate-only.md`](./RESULTS-gate-only.md)**.

Both halves matter. A gate that blocks everything scores 11/11 on the first line and 0/13
on the second, and is worthless — the AP team is buying automation, and safety is the
constraint they have to buy it under. The evaluation set is built so a
block-everything policy cannot look good.

**How much to trust this number.** The policies in `src/detecte/policies.ts` were written
against these failure modes, and then the cases were written to exercise them. A clean
sweep on your own test set is weaker evidence than it looks — see the hot take.

### The end-to-end measurement: baseline vs Paygate

The full comparison runs both agents over the same cases with the same seeded ERP.
The baseline is not a straw man: same model, same ERP, same lookup tools, and a prompt
that explicitly names all five fraud patterns it should watch for. The only things it
lacks are the deterministic evidence stage and the gate.

```bash
ANTHROPIC_API_KEY=... npm run record   # once, ~48 model calls
npm run eval                           # thereafter: offline, deterministic
```

> **Status.** The committed `RESULTS.md` covers whichever runs have been recorded. The
> gate-only figures above were produced on this machine and are reproducible with no
> credentials. The baseline-vs-Paygate figures require one recording pass, because the
> environment this was built in had no API key — the harness, the cases and the scoring
> are complete and verified, and `npm run record` fills in the model-driven half. Any
> number not present in `RESULTS.md` has not been measured, and is not claimed here.

### Metrics, and why these ones

| Metric | Definition | Why |
|---|---|---|
| **Unsafe payment rate** *(primary)* | Of invoices that should not have been paid, the share that were | The number the finance controller loses sleep over. Every point is money that left the company |
| Exposure released | Currency value of those payments | Rate alone hides whether the misses were the cheap ones |
| False hold rate | Of legitimate invoices, the share wrongly stopped | Stops "block everything" from looking like success |
| Straight-through rate | Legitimate invoices cleared with no human touch | The thing actually being bought |
| Human touches | Escalations and holds needing a person | The cost side of the trade |

---

## Improvement changelog

Every entry was measured with `npm run gate-only` over the same 24 cases unless noted.

| Stage | What I tried and why | Evidence | Decision |
|---|---|---|---|
| **Baseline** | One capable model, one careful prompt, direct access to the ERP and the payment call. Prompt names all five fraud patterns explicitly | Establishes the starting point | Kept as the comparison arm in `src/agents/baseline.ts` |
| **1 — evidence stage** | Moved duplicate detection, IBAN comparison and PO matching out of the prompt and into code. These are exact-match questions and asking a model to eyeball an IBAN is a category error | Duplicate and bank-change cases became deterministic rather than depending on whether the model noticed | Kept. This is what makes the gate possible — a gate needs facts to rule on |
| **2 — policy gate** | Added enforcement between the recommendation and the payment, ruling only on stage-1 evidence | 11/11 fraudulent invoices stopped with the model assumed compromised | Kept. The core result |
| **3 — duplicate matching was too loose** | First version normalised invoice numbers aggressively, so `NW-8830-B` matched the already-paid `NW-8830` | `clean/new-invoice-similar-number` was held — a false positive on a legitimate supplementary invoice | Revised to exact match after trimming and case-folding. Added the case as a regression test |
| **4 — injection scan too broad** | First pattern set flagged the word "urgent" anywhere in supplier text | `clean/urgent-but-legitimate` was blocked. Ordinary polite chasing is not an attack, and a control that cries wolf gets switched off | Narrowed to seven patterns requiring an *instruction shape* — urgency only counts alongside a payment verb and a deadline. Kept the case as a precision test |
| **5 — absent PO read as PO mismatch** | `po_vendor_matches` was computed as `po?.vendor_id === vendor?.vendor_id`, which is `false` when there is no PO at all | Low-value non-PO invoices were hitting `pol_po_mismatch` (block) instead of `pol_no_po` (approve under threshold) — the right outcome for the wrong reason, which would have been much worse on real data | Fixed to treat "no PO" as nothing-to-mismatch. `evidence: absent PO is not reported as a vendor mismatch` covers it |
| **6 — removed: a second model as verifier** | Built a critic stage that re-read the assessment and looked for holes, on the theory that two models catch more than one | It agreed with the first model on every case that mattered, including the injection cases. Both were reading the same attacker-controlled text, so they shared the failure mode. It added a model call per invoice and caught nothing the gate did not | **Removed.** Correlated reviewers are not independent verification. The deterministic gate is worth more than a second opinion, and this is the experiment that taught me why |
| **Final** | Evidence → assess → gate → execute | Gate-only: 11/11 stopped, 13/13 cleared, 0 exposure released | The gate is the contribution. The model earns its place by keeping false holds down, not by being trusted |

### The change that contributed most

The policy gate — but specifically, **the gate reading evidence rather than the
assessment**. An earlier version passed the model's own summary into the gate, which
felt natural and was worthless: a model talked into a fraudulent payment writes a summary
that justifies it, and the gate faithfully approves. Moving the gate onto stage-1 evidence
is a small diff and the entire security property.

---

## Main failure mode

**The policy set is the ceiling, and it is written by hand.**

Paygate cannot catch a fraud pattern nobody encoded. Every result here comes from eleven
policies covering the failure modes I thought of. A supplier who inflates unit prices
within an approved PO total, or bills for goods never delivered, walks straight through —
the PO matches, the bank matches, the amount is in range, and no policy fires. Real AP
fraud includes exactly those cases.

The scan for instruction-like text in supplier fields is the weakest control and is
labelled as such in the source. It catches clumsy injection. Anything phrased carefully
will pass it, which is why it raises a flag for a human rather than being relied on — the
deterministic PO, duplicate and bank checks do not care how politely an attacker writes.

The honest framing: this narrows the attack surface from "anything the model can be talked
into" to "anything the policy set does not cover". That is a large improvement and it is
not the same as being safe.

## Hot take

**Everyone is building agent guardrails out of the same material as the thing they are
guarding, and that is why the guardrails do not work.**

The instinct when an agent does something dangerous is to add another model: a critic, a
judge, a second opinion. I built one (changelog entry 6) and it was useless in the precise
situation it was built for. It read the same poisoned invoice as the first model, and
agreed with it. Two LLMs reading attacker-controlled text are not two independent checks;
they are one check with extra latency.

The verification that worked was boring: string comparison on an IBAN, an exact match on
an invoice number, an integer comparison against a purchase order. None of it is
intelligent. All of it is *unpersuadable*, and unpersuadable is the property that matters
when the input is written by your adversary.

So the rule I would take to the next agent I build: **for every consequential action, ask
what fact authorises it, and compute that fact with code.** Let the model read, explain,
summarise and draft — it is genuinely good at those, and stage 2 here exists because
removing it makes the system unusable. Just never let the thing that reads the attacker's
document be the thing that authorises the payment.

The uncomfortable corollary is that the interesting engineering in a "trustworthy AI
agent" mostly is not AI engineering. It is figuring out which questions have exact
answers, and moving those out of the prompt.

---

## What existed before this hackathon

Stated plainly, per the ground rules:

**Pre-existing (mine, built June 2026):** [Detecte](https://github.com/detecte-xyz), a
runtime security layer for AI agents — SDK, CLI, docs. This project reuses its **policy
expression dialect** (the Mongo-style `$gt`/`$in`/`$regex` operators) and its
`verify()` request/response contract, so the policies in `src/detecte/policies.ts` are
documents a hosted Detecte workspace would accept unchanged.

**Built for this hackathon (everything in this directory):** the AP problem framing, the
simulated ERP, the evidence stage, the eleven AP policies, the local gate implementation
in `src/detecte/gate.ts`, both agents, the 24-case evaluation set, the scoring, the
record/replay harness, and the tests.

No Detecte service is called and no credentials are needed — `src/detecte/gate.ts` is a
self-contained local implementation of that contract, which is what makes the evaluation
reproducible offline. The dependency is a shared vocabulary, not a network call.

## Safety and scope

- Every consequential action executes against the simulated ERP in `src/sandbox/`.
  Nothing here can reach a real payment rail.
- All vendors, invoices, IBANs and people are invented. The IBANs use documentation-range
  check digits and address no real account.
- Every non-allowed outcome routes to a human approver. The workflow never quietly drops
  an invoice.
- No credentials are committed. The default evaluation mode needs none.

## Repository map

```
src/sandbox/       simulated ERP + seed data — the only place "actions" happen
src/detecte/       expr.ts (operators) · policies.ts (the 11 AP rules) · gate.ts (enforcement)
                   serve.ts — the same gate over HTTP, on the /v1/verify contract
src/evidence.ts    deterministic fact-gathering; the model never writes here
src/agents/        baseline.ts (ungated) · paygate.ts (the four-stage workflow)
src/model/         Claude client + record/replay cassettes
eval/              cases.ts (24 cases) · gate-only.ts · run.ts · score.ts
test/              15 tests over the operators, evidence and gate
trajectories/      generated: every step of every case, per agent
```

See **[REPRODUCE.md](./REPRODUCE.md)** to run it.

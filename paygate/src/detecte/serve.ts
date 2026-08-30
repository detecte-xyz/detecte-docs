/**
 * The gate over HTTP.
 *
 * The evaluation runs the gate in-process, which is what keeps it offline and
 * deterministic. This server exists to show that the in-process gate is not a
 * bespoke shortcut: it speaks the same `POST /v1/verify` contract the
 * `@detecte/sdk` client speaks, so an operator can move enforcement out of the
 * agent process without touching `paygate.ts`.
 *
 *   npm run serve
 *   curl -s localhost:8787/v1/verify -H 'content-type: application/json' -d '{
 *     "agent": "agent_ap_paygate",
 *     "action": "execute_payment",
 *     "params": { "amount": 8400 },
 *     "evidence": { "duplicate_of": "pay_hist_0001" }
 *   }'
 */

import { createServer } from "node:http";

import { PolicyGate, type VerifyInput } from "./gate.js";
import { AP_POLICIES } from "./policies.js";

const PORT = Number(process.env.PORT ?? 8787);
const gate = new PolicyGate();

const server = createServer((req, res) => {
  const json = (status: number, body: unknown) => {
    const payload = JSON.stringify(body, null, 2);
    res.writeHead(status, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(payload),
    });
    res.end(payload);
  };

  if (req.method === "GET" && req.url === "/v1/policies") {
    return json(200, { data: AP_POLICIES });
  }

  if (req.method !== "POST" || req.url !== "/v1/verify") {
    return json(404, { error: { type: "not_found", message: `No route for ${req.method} ${req.url}` } });
  }

  let body = "";
  req.setEncoding("utf8");
  req.on("data", (chunk: string) => {
    body += chunk;
    // Refuse unbounded bodies rather than buffering whatever arrives.
    if (body.length > 1_000_000) {
      json(413, { error: { type: "payload_too_large", message: "Body exceeds 1MB." } });
      req.destroy();
    }
  });

  req.on("end", () => {
    if (res.writableEnded) return;

    let input: VerifyInput;
    try {
      input = JSON.parse(body) as VerifyInput;
    } catch {
      return json(400, { error: { type: "invalid_request", message: "Body is not valid JSON." } });
    }

    if (!input?.agent || !input?.action) {
      return json(400, {
        error: { type: "invalid_request", message: "`agent` and `action` are required." },
      });
    }

    // An absent evidence block must not read as "no red flags" — the gate would
    // allow everything. Treat it as a malformed request instead.
    if (input.evidence === undefined || input.evidence === null) {
      return json(400, {
        error: {
          type: "invalid_request",
          message:
            "`evidence` is required. Policies rule on verified evidence, and an empty " +
            "evidence block would allow every action.",
        },
      });
    }

    return json(200, gate.verify({ ...input, params: input.params ?? {} }));
  });
});

server.listen(PORT, () => {
  console.log(`Paygate policy gate listening on http://localhost:${PORT}`);
  console.log(`  POST /v1/verify    evaluate an action`);
  console.log(`  GET  /v1/policies  list the ${AP_POLICIES.length} active policies`);
});

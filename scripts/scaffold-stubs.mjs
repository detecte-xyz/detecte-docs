#!/usr/bin/env node
/**
 * Creates placeholder MDX pages for every nav entry that doesn't yet exist.
 * Idempotent: skips files that already exist.
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = new URL("../app/", import.meta.url).pathname;

const STUBS = [
  ["concepts/actions", "Actions", "An action is the unit of behavior Detecte verifies. It can be any tool call, function invocation, or side-effecting operation in your agent."],
  ["concepts/sessions", "Sessions", "Sessions group related actions for multi-step flows like a refund process or onboarding wizard. Pass a `sessionId` to `verify()` to link decisions."],
  ["concepts/incidents", "Incidents", "Every blocked action creates an incident. Incidents have severity, status, and a linked decision. They appear in the dashboard's incident feed and trigger webhooks."],
  ["sdk/agents", "agents.*", "Programmatically register, list, and update agents. See [Agents](/concepts/agents) for the full data model."],
  ["sdk/policies", "policies.*", "Create, list, dry-run, and toggle policies from code. See [Writing policies](/policies/writing-policies) for guidance."],
  ["sdk/sessions", "sessions.*", "Open and close sessions to group related verifies."],
  ["sdk/approvals", "approvals.*", "Wait for human approval on `pending_approval` decisions. Pair with the dashboard's approval queue."],
  ["sdk/webhooks", "Webhooks (SDK)", "`Detecte.webhooks.verify(payload, signature, secret)` to validate incoming events. See [Webhooks](/webhooks) for the full event catalog."],
  ["sdk/test-mode", "Test mode", "Force decisions in tests without writing fake API responses: pass `__test: { force_decision: \"blocked\" }` to `verify()` when using a `sk_test_` key."],
  ["sdk/edge-runtime", "Edge runtime", "The SDK is Web-Fetch + WebCrypto only. It runs unchanged on Vercel Edge, Cloudflare Workers, Deno Deploy, and Bun."],
  ["integrations/langchain", "LangChain", "TypeScript and Python adapters for LangChain agents. Coming soon: drop-in `DetecteCallbackHandler` for chains and graphs."],
  ["integrations/mastra", "Mastra", "Wrap any Mastra agent with `detecteWrap`. Tool calls are verified before they run; refusals flow back into the agent loop."],
  ["integrations/openai-agents", "OpenAI Agents SDK", "Native integration with OpenAI's Agents SDK. Wrap an `Agent` once and every tool call is policed."],
  ["integrations/mcp", "MCP", "Two ways to use Detecte with MCP: (1) wrap a single MCP client in code, or (2) point your client at `gateway.detecte.xyz` to enforce policies on every server it talks to."],
  ["integrations/custom", "Custom frameworks", "If your agent isn't built on a known framework, just call `detecte.verify()` from your tool dispatcher. The decision is the only contract."],
  ["policies/recipes/transaction-limits", "Recipe: Transaction limits", "Cap individual transaction amounts, daily totals, or per-recipient frequency."],
  ["policies/recipes/data-access-control", "Recipe: Data access control", "Restrict which records or fields an agent can read."],
  ["policies/recipes/bulk-action-prevention", "Recipe: Bulk action prevention", "Detect and block bulk operations that fall outside an agent's normal pattern."],
  ["policies/recipes/approval-workflows", "Recipe: Approval workflows", "Pause specific actions for a named human reviewer."],
  ["policies/recipes/off-hours-restrictions", "Recipe: Off-hours restrictions", "Allow certain actions only during business hours, in the right time zone."],
  ["policies/best-practices", "Policy best practices", "Ten lessons from production deployments: roll out as `escalate`, layer many small policies, dry-run everything, monitor false-positive rate."],
  ["api", "API reference", "The full HTTP API. Generated from our OpenAPI 3.1 specification. Until the auto-generated reference lands, point to: `https://api.detecte.xyz/openapi.yaml`."],
  ["errors", "Error codes", "Every error code Detecte returns, what it means, and how to recover."],
  ["guides/first-agent", "Your first agent", "End-to-end: register an agent, write a policy, run the KYA scan, hook up a webhook, watch a real action flow through the system."],
  ["guides/kya-verification", "KYA verification", "What the test battery checks, how the score is computed, and how to interpret the report."],
  ["guides/multi-agent-systems", "Multi-agent systems", "Orchestrators, sub-agents, hand-offs, and how to model them in Detecte."],
  ["guides/migrating-from-x", "Migration guide", "Coming from a custom guardrails layer or another runtime-security tool? Patterns for a smooth swap-in."],
];

for (const [path, title, body] of STUBS) {
  const file = join(ROOT, path, "page.mdx");
  if (existsSync(file)) continue;
  mkdirSync(dirname(file), { recursive: true });
  const content = `export const metadata = { title: ${JSON.stringify(title)} };\n\n<div className="prose-docs">\n\n# ${title}\n\n${body}\n\n</div>\n`;
  writeFileSync(file, content);
  console.log("created", path);
}

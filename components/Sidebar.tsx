"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

const NAV: Array<{ section: string; items: Array<{ href: string; label: string }> }> = [
  {
    section: "Getting started",
    items: [
      { href: "/", label: "Introduction" },
      { href: "/quickstart", label: "Quickstart" },
      { href: "/changelog", label: "Changelog" },
    ],
  },
  {
    section: "Concepts",
    items: [
      { href: "/concepts/agents", label: "Agents" },
      { href: "/concepts/actions", label: "Actions" },
      { href: "/concepts/policies", label: "Policies" },
      { href: "/concepts/decisions", label: "Decisions" },
      { href: "/concepts/sessions", label: "Sessions" },
      { href: "/concepts/incidents", label: "Incidents" },
    ],
  },
  {
    section: "SDK",
    items: [
      { href: "/sdk/install", label: "Install" },
      { href: "/sdk/verify", label: "verify()" },
      { href: "/sdk/agents", label: "agents.*" },
      { href: "/sdk/policies", label: "policies.*" },
      { href: "/sdk/sessions", label: "sessions.*" },
      { href: "/sdk/approvals", label: "approvals.*" },
      { href: "/sdk/webhooks", label: "Webhooks" },
      { href: "/sdk/errors", label: "Errors" },
      { href: "/sdk/test-mode", label: "Test mode" },
      { href: "/sdk/edge-runtime", label: "Edge runtime" },
    ],
  },
  {
    section: "Integrations",
    items: [
      { href: "/integrations/vercel-ai-sdk", label: "Vercel AI SDK" },
      { href: "/integrations/langchain", label: "LangChain" },
      { href: "/integrations/mastra", label: "Mastra" },
      { href: "/integrations/openai-agents", label: "OpenAI Agents" },
      { href: "/integrations/mcp", label: "MCP" },
      { href: "/integrations/custom", label: "Custom frameworks" },
    ],
  },
  {
    section: "Policies",
    items: [
      { href: "/policies/writing-policies", label: "Writing policies" },
      { href: "/policies/operators-reference", label: "Operators reference" },
      { href: "/policies/testing-policies", label: "Testing policies" },
      { href: "/policies/best-practices", label: "Best practices" },
      { href: "/policies/recipes/transaction-limits", label: "Recipe: Transaction limits" },
      { href: "/policies/recipes/data-access-control", label: "Recipe: Data access" },
      { href: "/policies/recipes/approval-workflows", label: "Recipe: Approvals" },
      { href: "/policies/recipes/off-hours-restrictions", label: "Recipe: Off-hours" },
      { href: "/policies/recipes/bulk-action-prevention", label: "Recipe: Bulk actions" },
    ],
  },
  {
    section: "Guides",
    items: [
      { href: "/guides/reference-implementation", label: "Reference implementation" },
      { href: "/guides/first-agent", label: "Your first agent" },
      { href: "/guides/kya-verification", label: "KYA verification" },
      { href: "/guides/multi-agent-systems", label: "Multi-agent systems" },
      { href: "/guides/migrating-from-x", label: "Migrating to Detecte" },
    ],
  },
  {
    section: "Reference",
    items: [
      { href: "/api", label: "API reference" },
      { href: "/webhooks", label: "Webhooks" },
      { href: "/errors", label: "Error codes" },
      { href: "/security", label: "Security" },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  return (
    <nav className="space-y-7 text-[13.5px]">
      {NAV.map((s) => (
        <div key={s.section}>
          <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-white/40">
            {s.section}
          </div>
          <ul className="space-y-1.5">
            {s.items.map((it) => {
              const active = pathname === it.href;
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    className={clsx(
                      "block rounded px-2 py-1 transition",
                      active ? "bg-white/[0.06] text-white" : "text-white/55 hover:text-white",
                    )}
                  >
                    {it.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

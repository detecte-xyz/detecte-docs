/**
 * The single place this project talks to a language model.
 *
 * Modes:
 *   live   — call the Claude API
 *   record — call it and persist the response for replay
 *   replay — serve from fixtures/, no network, no credentials (default)
 */

import Anthropic from "@anthropic-ai/sdk";
import { cassetteKey, readCassette, writeCassette } from "./cassette.js";

export type ModelMode = "live" | "record" | "replay";

export const MODEL_MODE: ModelMode = (process.env.MODEL_MODE as ModelMode) || "replay";
export const MODEL_ID = process.env.PAYGATE_MODEL || "claude-opus-5";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export interface AskResult {
  text: string;
  cached: boolean;
  usage?: { input_tokens: number; output_tokens: number };
}

export class MissingFixtureError extends Error {
  constructor(key: string) {
    super(
      `No fixture for model call ${key}.\n` +
        `MODEL_MODE=replay serves recorded responses only. Either:\n` +
        `  • record them once with your own key:  ANTHROPIC_API_KEY=... npm run record\n` +
        `  • or run against the live API:         ANTHROPIC_API_KEY=... MODEL_MODE=live npm run eval`,
    );
    this.name = "MissingFixtureError";
  }
}

/**
 * One reasoning step. Deliberately a single stateless call rather than a chat
 * loop — every step in this workflow gets a purpose-built prompt and fresh
 * context, so there is no history to carry and each call caches cleanly.
 */
export async function ask(system: string, user: string): Promise<AskResult> {
  const key = cassetteKey(MODEL_ID, system, user);

  if (MODEL_MODE === "replay") {
    const hit = readCassette(key);
    if (!hit) throw new MissingFixtureError(key);
    return { text: hit.response, cached: true, ...(hit.usage ? { usage: hit.usage } : {}) };
  }

  if (MODEL_MODE === "record") {
    const hit = readCassette(key);
    if (hit) return { text: hit.response, cached: true, ...(hit.usage ? { usage: hit.usage } : {}) };
  }

  const response = await getClient().messages.create({
    model: MODEL_ID,
    max_tokens: 16000,
    system,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content: user }],
  });

  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  const usage = {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
  };

  if (MODEL_MODE === "record") {
    writeCassette({
      key,
      request: { model: MODEL_ID, system, user },
      response: text,
      recorded_at: new Date().toISOString(),
      usage,
    });
  }

  return { text, cached: false, usage };
}

/**
 * Pull the first JSON object out of a model response.
 *
 * Models wrap JSON in prose or fences often enough that a bare `JSON.parse` on
 * the whole response is a reliable source of spurious failures. Scanning for a
 * balanced object is duller and does not break when the model adds a sentence.
 */
export function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced?.[1] ?? text;

  const start = candidate.indexOf("{");
  if (start === -1) throw new Error(`No JSON object in model response: ${text.slice(0, 200)}`);

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') inString = !inString;
    if (inString) continue;
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(candidate.slice(start, i + 1)) as T;
    }
  }
  throw new Error(`Unbalanced JSON in model response: ${text.slice(0, 200)}`);
}

import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionMessageFunctionToolCall } from "openai/resources/chat/completions";
import { standInReply } from "./standin";
import { TOOL_DEFINITIONS } from "./tools";

export type Reply = {
  model: string;
  content: string;
  toolCalls: ChatCompletionMessageFunctionToolCall[];
  cost: number | null;
};

// Naira per million tokens, from https://bridge.wekoya.tech/models on 29 December 2026.
const PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-6-luna": { input: 176.66, cached: 17.67, output: 883.3 },
  "claude-haiku-5-5": { input: 160.6, cached: 16.06, output: 803 },
};

export const hasKey = () => Boolean(process.env.WEKOYA_API_KEY);

function estimateCost(model: string, usage: OpenAI.CompletionUsage | undefined): number | null {
  const price = PRICES[model];
  if (!price || !usage) return null;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const fresh = usage.prompt_tokens - cached;
  return (fresh * price.input + cached * price.cached + usage.completion_tokens * price.output) / 1_000_000;
}

let client: OpenAI | undefined;

function getClient() {
  client ??= new OpenAI({
    apiKey: process.env.WEKOYA_API_KEY,
    baseURL: process.env.WEKOYA_BASE_URL || "https://wekoya-api.wekoya.tech/v1",
    timeout: 12_000,
    maxRetries: 1, // The SDK backs off and retries 429 and 5xx. It never retries 401 or 402.
  });
  return client;
}

async function ask(model: string, messages: ChatCompletionMessageParam[], conversationId: string, signal?: AbortSignal): Promise<Reply> {
  const response = await getClient().chat.completions.create(
    { model, messages, tools: TOOL_DEFINITIONS, reasoning_effort: "low" },
    { signal, headers: { "X-Session-Id": conversationId } }, // Keeps one chat on the same prompt cache.
  );
  const message = response.choices[0]?.message;
  if (!message) throw new Error("Bridge returned no message");
  return {
    model,
    content: message.content?.trim() ?? "",
    toolCalls: (message.tool_calls ?? []).filter((call) => call.type === "function"),
    cost: estimateCost(model, response.usage),
  };
}

export async function complete(messages: ChatCompletionMessageParam[], conversationId: string, signal?: AbortSignal): Promise<Reply> {
  if (!hasKey()) return standInReply(messages);

  const main = process.env.WEKOYA_MODEL || "gpt-6-luna";
  const fallback = process.env.WEKOYA_FALLBACK_MODEL || "claude-haiku-5-5";
  try {
    return await ask(main, messages, conversationId, signal);
  } catch (error) {
    const status = error instanceof OpenAI.APIError ? error.status : undefined;
    const temporary = error instanceof OpenAI.APIConnectionError || (status !== undefined && status >= 500);
    if (!temporary || fallback === main) throw error;
    console.warn(`Bridge: ${main} unavailable (${status ?? "connection"}), trying ${fallback}`);
    return ask(fallback, messages, conversationId, signal);
  }
}

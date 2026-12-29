import OpenAI from "openai";
import { UNAVAILABLE, runAgent, type Trace } from "./agent";
import { hasKey } from "./bridge";
import { q } from "./db";
import { today } from "./hotel";

export type Channel = "whatsapp" | "web";
export const MAX_MESSAGE = 500;

export class RequestError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function addMessage(conversationId: string, role: string, text: string, trace?: Trace) {
  await q("insert into messages (conversation_id, role, text, trace) values ($1,$2,$3,$4)", [
    conversationId, role, text, trace ? JSON.stringify(trace) : null,
  ]);
  await q("update conversations set updated_at = now() where id = $1", [conversationId]);
}

export async function getConversation(sessionId: string, id: string) {
  const [row] = await q("select * from conversations where id = $1 and session_id = $2", [id, sessionId]);
  if (!row) throw new RequestError("Chat not found", 404);
  return row;
}

const limit = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) ? value : fallback;
};

async function countUse(key: string): Promise<number> {
  const [row] = await q(
    "insert into usage_counts (key, count) values ($1, 1) on conflict (key) do update set count = usage_counts.count + 1 returning count",
    [key],
  );
  return row.count;
}

/** Protects the Bridge credit on a public link. The visitor is counted first so one person cannot use up the shared limit. */
async function withinLimits(visitor: string): Promise<boolean> {
  if (!hasKey()) return true;
  if ((await countUse(`${today()}:visitor:${visitor}`)) > limit("VISITOR_DAILY_REPLIES", 40)) return false;
  return (await countUse(`${today()}:all`)) <= limit("DAILY_AI_REPLIES", 200);
}

async function lock(conversationId: string) {
  const rows = await q(
    "update conversations set busy_until = now() + interval '65 seconds' where id = $1 and (busy_until is null or busy_until < now()) returning id",
    [conversationId],
  );
  if (!rows.length) throw new RequestError("The assistant is still replying. Try again in a moment.", 409);
}

const unlock = (conversationId: string) => q("update conversations set busy_until = null where id = $1", [conversationId]);

async function handToReception(conversationId: string, reason: string, trace: Trace) {
  const rows = await q("update conversations set status = 'needs_human', handoff_reason = $1 where id = $2 and status <> 'human' returning id", [
    reason, conversationId,
  ]);
  if (rows.length) await addMessage(conversationId, "bot", UNAVAILABLE, trace);
}

async function botReply(sessionId: string, conversationId: string, visitor: string) {
  const blank: Trace = { steps: [], model: "", cost: null, ms: 0 };
  try {
    if (!(await withinLimits(visitor))) {
      await handToReception(conversationId, "The demo has reached its AI limit for today.", { ...blank, error: "Daily demo limit reached" });
      return;
    }
    const result = await runAgent({ sessionId, conversationId });
    if (!result) return;
    // Only post if a receptionist has not taken over in the last moment.
    const rows = await q(
      `insert into messages (conversation_id, role, text, trace)
       select $1, 'bot', $2, $3 from conversations where id = $1 and status <> 'human' returning id`,
      [conversationId, result.text, JSON.stringify(result.trace)],
    );
    if (rows.length) await q("update conversations set updated_at = now() where id = $1", [conversationId]);
  } catch (error) {
    const status = error instanceof OpenAI.APIError ? error.status : undefined;
    console.error("Bot reply failed:", status ?? "", error instanceof Error ? error.message : error);
    const why =
      status === 402 ? "Bridge credit has run out" : status === 401 ? "Bridge rejected the API key" : status === 429 ? "Bridge is rate limiting" : "AI call failed";
    await handToReception(conversationId, "The assistant could not reply. Please continue with the guest.", { ...blank, error: why });
  }
}

/** Every channel calls this. A real WhatsApp webhook would too, after finding the guest's conversation. */
export async function handleGuestMessage(sessionId: string, conversationId: string, text: string, visitor: string) {
  const clean = text.trim();
  if (!clean) throw new RequestError("Write a message first");
  if (clean.length > MAX_MESSAGE) throw new RequestError(`Keep messages under ${MAX_MESSAGE} characters`);

  const conversation = await getConversation(sessionId, conversationId);
  if (conversation.is_sample) throw new RequestError("This is a sample chat");
  const [{ n }] = await q("select count(*)::int as n from messages where conversation_id = $1", [conversationId]);
  if (n >= 300) throw new RequestError("This chat is full. Use Start over to begin a new one.", 429);

  if (conversation.status !== "bot") {
    await addMessage(conversationId, "guest", clean);
    return;
  }
  await lock(conversationId);
  try {
    await addMessage(conversationId, "guest", clean);
    await botReply(sessionId, conversationId, visitor);
  } finally {
    await unlock(conversationId);
  }
}

export async function takeOver(sessionId: string, conversationId: string) {
  await getConversation(sessionId, conversationId);
  const rows = await q("update conversations set status = 'human' where id = $1 and status <> 'human' returning id", [conversationId]);
  if (rows.length) await addMessage(conversationId, "system", "Ada from reception joined the chat");
}

export async function handBack(sessionId: string, conversationId: string, visitor: string) {
  const conversation = await getConversation(sessionId, conversationId);
  if (conversation.is_sample) throw new RequestError("This is a sample chat");
  const rows = await q("update conversations set status = 'bot', handoff_reason = null where id = $1 and status <> 'bot' returning id", [conversationId]);
  if (!rows.length) return;
  await addMessage(conversationId, "system", "Reception handed the chat back to the assistant");

  // If the guest is still waiting for an answer, the assistant picks it up.
  const [last] = await q("select role from messages where conversation_id = $1 and role <> 'system' order by id desc limit 1", [conversationId]);
  if (last?.role !== "guest") return;
  await lock(conversationId);
  try {
    await botReply(sessionId, conversationId, visitor);
  } finally {
    await unlock(conversationId);
  }
}

export async function staffReply(sessionId: string, conversationId: string, text: string) {
  const clean = text.trim();
  if (!clean || clean.length > MAX_MESSAGE) throw new RequestError("Write a reply of up to 500 characters");
  const conversation = await getConversation(sessionId, conversationId);
  if (conversation.status !== "human") throw new RequestError("Take over the chat before replying", 409);
  await addMessage(conversationId, "staff", clean);
}

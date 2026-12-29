import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

// Runs the real engine against an in-memory Postgres and a fake Bridge server that speaks the same protocol.
process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.WEKOYA_MODEL;
delete process.env.WEKOYA_FALLBACK_MODEL;

const { q } = await import("@/lib/db");
const { runTool } = await import("@/lib/tools");
const { addDays, today, ROOMS, alreadyTaken } = await import("@/lib/hotel");
const { handleGuestMessage, handBack, staffReply, takeOver } = await import("@/lib/conversation");

type Handler = (body: any, headers: any) => { status?: number; message?: any } | Promise<{ status?: number; message?: any }>;
let server: Server;
let requests: any[] = [];
let respond: Handler = () => ({ message: { content: "ok" } });

const text = (content: string) => ({ message: { role: "assistant", content } });
const tool = (name: string, args: object) => ({
  message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name, arguments: JSON.stringify(args) } }] },
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      const body = JSON.parse(raw);
      requests.push({ url: req.url, body, headers: req.headers });
      const r = await respond(body, req.headers);
      res.writeHead(r.status ?? 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r.status && r.status >= 400
        ? { error: { type: "test", message: "test error" } }
        : { id: "x", object: "chat.completion", choices: [{ index: 0, message: r.message }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  process.env.WEKOYA_BASE_URL = `http://127.0.0.1:${(server.address() as any).port}/v1`;
  process.env.WEKOYA_API_KEY = "test-key";
});
afterAll(() => server.close());

let session: string, chat: string, visitor: string;
beforeEach(async () => {
  requests = [];
  process.env.DAILY_AI_REPLIES = "1000";
  process.env.VISITOR_DAILY_REPLIES = "40";
  session = randomUUID(); chat = randomUUID(); visitor = randomUUID();
  await q("insert into sessions (id) values ($1)", [session]);
  await q("insert into conversations (id, session_id, channel, guest_name) values ($1,$2,'whatsapp','Guest')", [chat, session]);
});

const messages = () => q("select role, text, trace from messages where conversation_id = $1 order by id", [chat]);
const status = async () => (await q("select status from conversations where id = $1", [chat]))[0].status;
const ctx = () => ({ sessionId: session, conversationId: chat });

/** A date when the family suite has rooms free. */
function freeDate() {
  let d = addDays(today(), 3);
  while (alreadyTaken("family", d) > 0) d = addDays(d, 1);
  return d;
}

test("books a room through Bridge tool calls", async () => {
  const checkIn = freeDate();
  const stay = { room_type: "family", check_in: checkIn, check_out: addDays(checkIn, 1), guests: 4, guest_name: "Bola Ade" };
  respond = (body) => (body.messages.at(-1).role === "tool" ? text("Held for you.") : tool("hold_room", stay));
  await handleGuestMessage(session, chat, "Yes, book it for Bola Ade", visitor);

  expect(requests[0].url).toBe("/v1/chat/completions");
  expect(requests[0].headers.authorization).toBe("Bearer test-key");
  expect(requests[0].body.model).toBe("gpt-6-luna");
  expect(requests[1].body.messages.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1" });
  const [booking] = await q("select * from bookings where session_id = $1", [session]);
  expect(booking).toMatchObject({ guest_name: "Bola Ade", total: 150000, status: "held" });
  const reply = (await messages()).at(-1)!;
  expect(reply.text).toBe("Held for you.");
  expect(JSON.parse(reply.trace).cost).toBeCloseTo((2 * (1000 * 176.66 + 100 * 883.3)) / 1e6);
});

test("cannot overbook, repeat a hold, or book bad dates", async () => {
  const d = freeDate();
  const stay = { room_type: "family", check_in: d, check_out: addDays(d, 1), guests: 2 };
  const first = await runTool("hold_room", JSON.stringify({ ...stay, guest_name: "Guest One" }), ctx());
  const again = await runTool("hold_room", JSON.stringify({ ...stay, guest_name: "Guest One" }), ctx());
  expect(again.booking_ref).toBe(first.booking_ref);
  for (let i = 1; i < ROOMS.family.count; i++) await runTool("hold_room", JSON.stringify({ ...stay, guest_name: `Guest X${i}` }), ctx());
  expect(await runTool("hold_room", JSON.stringify({ ...stay, guest_name: "Too Late" }), ctx())).toHaveProperty("error");
  expect(await runTool("check_rooms", JSON.stringify({ check_in: "2020-01-01", check_out: "2020-01-02", guests: 1 }), ctx())).toHaveProperty("error");
  expect(await runTool("check_rooms", JSON.stringify({ check_in: "2027-02-30", check_out: "2027-03-02", guests: 1 }), ctx())).toHaveProperty("error");
  expect(await runTool("toString", "{}", ctx())).toHaveProperty("error");
});

test("a person takes over, the bot stays silent, then picks up again", async () => {
  respond = (body) => (body.messages.at(-1).role === "tool" ? text("Reception will reply here.") : tool("call_human", { summary: "Wants a refund" }));
  await handleGuestMessage(session, chat, "I want a refund", visitor);
  expect(await status()).toBe("needs_human");
  expect((await messages()).at(-1)!.text).toBe("Reception will reply here.");

  await expect(staffReply(session, chat, "Hi")).rejects.toThrow("Take over");
  await takeOver(session, chat);
  await staffReply(session, chat, "Hello, this is Ada. I can help.");
  const before = requests.length;
  await handleGuestMessage(session, chat, "Thanks. What time is breakfast?", visitor);
  expect(requests.length).toBe(before);

  respond = () => text("Breakfast is 6:30am to 10:30am.");
  await handBack(session, chat, visitor);
  expect(await status()).toBe("bot");
  expect((await messages()).at(-1)!.text).toContain("Breakfast");
  expect(JSON.stringify(requests.at(-1).body.messages)).toContain("this is Ada");
});

test("drops the bot's reply if staff take over while it is thinking", async () => {
  respond = async () => {
    await takeOver(session, chat);
    return text("Too late");
  };
  await handleGuestMessage(session, chat, "Hello", visitor);
  expect((await messages()).map((m) => m.text)).not.toContain("Too late");
});

test("uses the fallback model when the main one is down", async () => {
  respond = (body) => (body.model === "gpt-6-luna" ? { status: 503 } : text("Hello from the backup"));
  await handleGuestMessage(session, chat, "Hello", visitor);
  const last = (await messages()).at(-1)!;
  expect(last.text).toBe("Hello from the backup");
  expect(JSON.parse(last.trace).model).toBe("claude-haiku-5-5");
});

test("hands over to reception when credit runs out", async () => {
  respond = () => ({ status: 402 });
  await handleGuestMessage(session, chat, "Hello", visitor);
  expect(requests.length).toBe(1);
  expect(await status()).toBe("needs_human");
  expect(JSON.parse((await messages()).at(-1)!.trace).error).toContain("credit");
});

test("stops calling Bridge once a visitor hits the daily limit", async () => {
  process.env.VISITOR_DAILY_REPLIES = "1";
  respond = () => text("Hi");
  await handleGuestMessage(session, chat, "One", visitor);
  await handleGuestMessage(session, chat, "Two", visitor);
  expect(requests.length).toBe(1);
  expect(await status()).toBe("needs_human");
});

test("a visitor cannot reach another visitor's chat", async () => {
  await expect(handleGuestMessage(randomUUID(), chat, "Hello", visitor)).rejects.toThrow("not found");
  await expect(takeOver(randomUUID(), chat)).rejects.toThrow("not found");
});

import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { addMessage, RequestError } from "./conversation";
import { q } from "./db";

const COOKIE = "bridge_demo_session";

export async function sessionId(): Promise<string> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) throw new RequestError("No session", 401);
  return id;
}

/** A visitor is counted by a one-way hash of their address, never the address itself. */
export function visitorKey(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  return createHash("sha256").update(`bridge-demo:${ip}`).digest("hex").slice(0, 24);
}

export async function startSession(reset: boolean) {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing) {
    const found = await q("select id from sessions where id = $1", [existing]);
    if (found.length && !reset) return;
    if (found.length) await q("delete from sessions where id = $1", [existing]);
  }
  // Old demo sessions are cleared after a week.
  await q("delete from sessions where created_at < now() - interval '7 days'");

  const id = randomUUID();
  await q("insert into sessions (id) values ($1)", [id]);
  await createChat(id, "whatsapp", "You (WhatsApp)");
  await createChat(id, "web", "You (website)");
  await sampleChat(id);
  jar.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 604800 });
}

async function createChat(session: string, channel: string, name: string, sample = false) {
  const id = randomUUID();
  await q("insert into conversations (id, session_id, channel, guest_name, is_sample) values ($1,$2,$3,$4,$5)", [id, session, channel, name, sample]);
  return id;
}

async function sampleChat(session: string) {
  const id = await createChat(session, "whatsapp", "Tunde Bello", true);
  await addMessage(id, "guest", "Good afternoon. I was charged twice for my stay last week. I need one payment refunded.");
  await addMessage(id, "bot", "I'm sorry about that, Mr Bello. I've passed this to reception with your details, and someone will reply to you here shortly.");
  await q("update conversations set status = 'needs_human', handoff_reason = $1, updated_at = now() - interval '12 minutes' where id = $2", [
    "Says he was charged twice for last week's stay and wants one payment refunded.", id,
  ]);
}

export function route(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      return NextResponse.json((await handler(request)) ?? { ok: true });
    } catch (error) {
      if (error instanceof RequestError) return NextResponse.json({ error: error.message }, { status: error.status });
      console.error(error);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

export async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (data && typeof data === "object") return data;
  } catch {}
  throw new RequestError("Invalid request");
}

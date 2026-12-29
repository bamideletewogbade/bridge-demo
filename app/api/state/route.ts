import { hasKey } from "@/lib/bridge";
import { q } from "@/lib/db";
import { ROOMS, type RoomType } from "@/lib/hotel";
import { RequestError } from "@/lib/conversation";
import { route, sessionId } from "@/lib/session";
import type { State } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = route(async (): Promise<State> => {
  const id = await sessionId();
  const [chats, messages, bookings, tickets] = await Promise.all([
    q("select id, channel, guest_name, is_sample, status, handoff_reason, updated_at, (busy_until is not null and busy_until > now()) as busy from conversations where session_id = $1 order by updated_at desc, id", [id]),
    q("select m.id, m.conversation_id, m.role, m.text, m.trace, m.created_at from messages m join conversations c on c.id = m.conversation_id where c.session_id = $1 order by m.id", [id]),
    q("select ref, room_type, check_in, check_out, guests, guest_name, total, status from bookings where session_id = $1 order by created_at desc", [id]),
    q("select ref, room, category, detail, status from tickets where session_id = $1 order by created_at desc", [id]),
  ]);
  if (!chats.length) throw new RequestError("No session", 401);
  return {
    live: hasKey(),
    chats: chats.map((c) => ({
      id: c.id, channel: c.channel, name: c.guest_name, sample: c.is_sample, status: c.status,
      reason: c.handoff_reason, busy: c.busy && c.status === "bot", updatedAt: new Date(c.updated_at).toISOString(),
      messages: messages.filter((m) => m.conversation_id === c.id).map((m) => ({
        id: m.id, role: m.role, text: m.text, trace: m.trace ? JSON.parse(m.trace) : null, at: new Date(m.created_at).toISOString(),
      })),
    })),
    bookings: bookings.map((b) => ({
      ref: b.ref, room: ROOMS[b.room_type as RoomType].label, checkIn: b.check_in, checkOut: b.check_out,
      guests: b.guests, name: b.guest_name, total: b.total, status: b.status,
    })),
    tickets: tickets.map((t) => ({ ref: t.ref, room: t.room, category: t.category, detail: t.detail, status: t.status })),
  };
});

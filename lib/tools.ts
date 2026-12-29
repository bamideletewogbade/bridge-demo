import { randomInt } from "node:crypto";
import { z } from "zod";
import { q } from "./db";
import { ROOMS, alreadyTaken, isDate, nightsBetween, today, type RoomType } from "./hotel";

export type ToolContext = { sessionId: string; conversationId: string };

const date = z.string().refine(isDate, "Use a real date as YYYY-MM-DD");
const roomType = z.enum(["standard", "deluxe", "family"]);

const schemas = {
  check_rooms: z.object({ check_in: date, check_out: date, guests: z.number().int().min(1).max(20) }),
  hold_room: z.object({
    room_type: roomType,
    check_in: date,
    check_out: date,
    guests: z.number().int().min(1).max(20),
    guest_name: z.string().trim().min(2).max(80),
  }),
  cancel_hold: z.object({ booking_ref: z.string().trim().max(20) }),
  create_ticket: z.object({
    room: z.string().trim().min(1).max(20),
    category: z.enum(["maintenance", "housekeeping", "food", "other"]),
    detail: z.string().trim().min(3).max(300),
  }),
  call_human: z.object({ summary: z.string().trim().min(3).max(300) }),
};

export type ToolName = keyof typeof schemas;

const stay = {
  check_in: { type: "string", description: "First night, YYYY-MM-DD" },
  check_out: { type: "string", description: "Day the guest leaves, YYYY-MM-DD" },
  guests: { type: "integer", description: "Number of adults and children" },
};

function define(name: ToolName, description: string, properties: Record<string, unknown>) {
  return {
    type: "function" as const,
    function: {
      name,
      description,
      parameters: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
    },
  };
}

export const TOOL_DEFINITIONS = [
  define("check_rooms", "Look up free rooms and prices for a stay. Always use this before quoting availability or a total.", stay),
  define(
    "hold_room",
    "Hold a room. Only call this after the guest has given a name and clearly agreed to the room, dates and total.",
    {
      room_type: { type: "string", enum: ["standard", "deluxe", "family"] },
      ...stay,
      guest_name: { type: "string", description: "The name the guest gave" },
    },
  ),
  define("cancel_hold", "Cancel a room hold made in this chat, when the guest asks to cancel it.", {
    booking_ref: { type: "string", description: "For example PV-1234" },
  }),
  define("create_ticket", "Log a request or problem from a guest who is staying in the hotel. Needs their room number.", {
    room: { type: "string", description: "Room number" },
    category: { type: "string", enum: ["maintenance", "housekeeping", "food", "other"] },
    detail: { type: "string", description: "What the guest needs, in clear English" },
  }),
  define(
    "call_human",
    "Pass the chat to the reception team. Use it for complaints, refunds, safety issues, anything you are unsure about, or when the guest asks for a person.",
    { summary: { type: "string", description: "One or two sentences so staff can help without reading the whole chat" } },
  ),
];

async function freeRooms(sessionId: string, type: RoomType, nights: string[]): Promise<number> {
  const held = await q(
    "select check_in, check_out from bookings where session_id = $1 and room_type = $2 and status <> 'cancelled'",
    [sessionId, type],
  );
  const perNight = nights.map((night) => {
    const holds = held.filter((b) => b.check_in <= night && night < b.check_out).length;
    return ROOMS[type].count - alreadyTaken(type, night) - holds;
  });
  return Math.max(0, Math.min(...perNight));
}

function checkStay(checkIn: string, checkOut: string): { nights: string[] } | { error: string } {
  if (checkIn < today()) return { error: `Check-in is in the past. Today is ${today()}.` };
  const nights = nightsBetween(checkIn, checkOut);
  if (nights.length < 1) return { error: "Check-out must be after check-in." };
  if (nights.length > 30) return { error: "Stays over 30 nights are handled by reception." };
  return { nights };
}

const newRef = (prefix: string) => `${prefix}-${randomInt(10000, 100000)}`;

export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<Record<string, unknown>> {
  if (!Object.hasOwn(schemas, name)) return { error: `Unknown tool ${name}` };

  let json: unknown;
  try {
    json = JSON.parse(rawArgs || "{}");
  } catch {
    return { error: "Arguments were not valid JSON." };
  }
  const parsed = schemas[name as ToolName].safeParse(json);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  }

  switch (name as ToolName) {
    case "check_rooms": {
      const args = parsed.data as z.infer<typeof schemas.check_rooms>;
      const stayCheck = checkStay(args.check_in, args.check_out);
      if ("error" in stayCheck) return stayCheck;
      const { nights } = stayCheck;
      const options = [];
      for (const [type, room] of Object.entries(ROOMS) as [RoomType, (typeof ROOMS)[RoomType]][]) {
        if (room.sleeps < args.guests) continue;
        const free = await freeRooms(ctx.sessionId, type, nights);
        options.push({
          room_type: type,
          name: room.label,
          details: room.note,
          sleeps: room.sleeps,
          rooms_free: free,
          price_per_night_naira: room.price,
          total_naira: room.price * nights.length,
        });
      }
      if (!options.length) return { nights: nights.length, options, note: "No single room fits this group. Offer to call reception." };
      return { nights: nights.length, options };
    }

    case "hold_room": {
      const args = parsed.data as z.infer<typeof schemas.hold_room>;
      const stayCheck = checkStay(args.check_in, args.check_out);
      if ("error" in stayCheck) return stayCheck;
      const { nights } = stayCheck;
      const room = ROOMS[args.room_type];
      if (args.guests > room.sleeps) return { error: `${room.label} sleeps ${room.sleeps}.` };

      const same = await q(
        `select ref, total from bookings where conversation_id = $1 and room_type = $2 and check_in = $3
         and check_out = $4 and lower(guest_name) = lower($5) and status <> 'cancelled'`,
        [ctx.conversationId, args.room_type, args.check_in, args.check_out, args.guest_name],
      );
      if (same.length) return { booking_ref: same[0].ref, total_naira: same[0].total, note: "This room was already held." };

      if ((await freeRooms(ctx.sessionId, args.room_type, nights)) < 1) {
        return { error: "That room type is full for these dates. Check rooms again and offer another option." };
      }
      const ref = newRef("PV");
      const total = room.price * nights.length;
      await q(
        `insert into bookings (ref, session_id, conversation_id, room_type, check_in, check_out, guests, guest_name, total)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [ref, ctx.sessionId, ctx.conversationId, args.room_type, args.check_in, args.check_out, args.guests, args.guest_name, total],
      );
      await q("update conversations set guest_name = $1 where id = $2", [args.guest_name, ctx.conversationId]);
      return { booking_ref: ref, room: room.label, total_naira: total, held_until: `6pm on ${args.check_in}` };
    }

    case "cancel_hold": {
      const args = parsed.data as z.infer<typeof schemas.cancel_hold>;
      const rows = await q(
        "update bookings set status = 'cancelled' where conversation_id = $1 and upper(ref) = upper($2) and status <> 'cancelled' returning ref",
        [ctx.conversationId, args.booking_ref],
      );
      return rows.length ? { cancelled: rows[0].ref } : { error: "No active hold with that reference in this chat." };
    }

    case "create_ticket": {
      const args = parsed.data as z.infer<typeof schemas.create_ticket>;
      const ref = newRef("RQ");
      await q(
        `insert into tickets (ref, session_id, conversation_id, room, category, detail) values ($1,$2,$3,$4,$5,$6)`,
        [ref, ctx.sessionId, ctx.conversationId, args.room, args.category, args.detail],
      );
      return { ticket_ref: ref, status: "Sent to the front desk" };
    }

    case "call_human": {
      const args = parsed.data as z.infer<typeof schemas.call_human>;
      await q("update conversations set status = 'needs_human', handoff_reason = $1 where id = $2 and status = 'bot'", [
        args.summary,
        ctx.conversationId,
      ]);
      return { status: "Reception has been alerted. Tell the guest someone will reply here shortly." };
    }
  }
}

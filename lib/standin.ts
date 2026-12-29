import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { Reply } from "./bridge";
import { ROOMS, addDays, today, weekday, type RoomType } from "./hotel";

// Scripted replies for running the app without a Bridge key. This is not AI.
// It returns the same shape as Bridge, so the tools and the desk are exercised for real.

const say = (content: string): Reply => ({ model: "stand-in", content, toolCalls: [], cost: 0 });

const use = (name: string, args: object): Reply => ({
  model: "stand-in",
  content: "",
  toolCalls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
  cost: 0,
});

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

function nextFriday() {
  let date = today();
  while (weekday(date) !== "Friday") date = addDays(date, 1);
  return date;
}

export function standInReply(messages: ChatCompletionMessageParam[]): Reply {
  const last = messages.at(-1)!;
  const guestTexts = messages.filter((m) => m.role === "user").map((m) => String(m.content));
  const text = (guestTexts.at(-1) ?? "").toLowerCase();
  const checkIn = nextFriday();
  const stay = { check_in: checkIn, check_out: addDays(checkIn, 1), guests: 2 };

  if (last.role === "tool") {
    const result = JSON.parse(String(last.content));
    if (result.error) return say(`Sorry, I couldn't do that. ${result.error}`);
    if (result.options) {
      const lines = result.options
        .filter((o: any) => o.rooms_free > 0)
        .map((o: any) => `• ${o.name}: ${naira(o.price_per_night_naira)} a night (${o.details})`);
      return say(`Yes, we have rooms this Friday:\n${lines.join("\n")}\nBreakfast is included. Which one would you like, and what name should I use?`);
    }
    if (result.booking_ref) return say(`Done. Your room is held under ${result.booking_ref}, total ${naira(result.total_naira)}. You can pay when you arrive.`);
    if (result.ticket_ref) return say(`Sorry about that. I've sent it to the front desk as ${result.ticket_ref}.`);
    if (result.cancelled) return say(`I've cancelled ${result.cancelled}.`);
    return say("I've told reception. Someone will reply to you here shortly.");
  }

  if (/refund|manager|human|person|someone|complain/.test(text)) return use("call_human", { summary: `Guest asked for help: "${guestTexts.at(-1)?.slice(0, 200)}"` });
  const room = text.match(/\b(\d{3})\b/);
  if (room && /ac|towel|light|water|tv|work|bring/.test(text)) {
    return use("create_ticket", { room: room[1], category: "maintenance", detail: guestTexts.at(-1)!.slice(0, 300) });
  }
  const type = (Object.keys(ROOMS) as RoomType[]).find((t) => text.includes(t));
  if (type) {
    const name = guestTexts.at(-1)!.match(/(?:name is|for|i'm|i am)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/)?.[1];
    return name ? use("hold_room", { room_type: type, ...stay, guest_name: name }) : say("Good choice. What name should I put on the booking?");
  }
  if (/room|book|friday|night/.test(text)) return use("check_rooms", stay);
  if (/check.?in|check.?out/.test(text)) return say("Check-in starts at 2pm and check-out is by 12 noon.");
  if (/breakfast/.test(text)) return say("Breakfast is included and runs from 6:30am to 10:30am.");
  return say("Hello, welcome to Palmview Hotel. I can check rooms, hold one for you, or pass a request to the front desk. What do you need?");
}

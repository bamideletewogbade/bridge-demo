import type { Trace } from "./agent";

export type Message = { id: number; role: "guest" | "bot" | "staff" | "system"; text: string; trace: Trace | null; at: string };
export type Chat = {
  id: string;
  channel: "whatsapp" | "web";
  name: string;
  sample: boolean;
  status: "bot" | "needs_human" | "human";
  reason: string | null;
  busy: boolean;
  updatedAt: string;
  messages: Message[];
};
export type Booking = { ref: string; room: string; checkIn: string; checkOut: string; guests: number; name: string; total: number; status: "held" | "confirmed" | "cancelled" };
export type Ticket = { ref: string; room: string; category: string; detail: string; status: "open" | "done" };
export type State = { live: boolean; chats: Chat[]; bookings: Booking[]; tickets: Ticket[] };

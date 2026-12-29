export const HOTEL = {
  name: "Palmview Hotel",
  area: "Lekki Phase 1, Lagos",
};

export const FACTS = `
- Location: Lekki Phase 1, Lagos. About 45 minutes from the airport in light traffic.
- Check-in from 2pm. Check-out by 12 noon. Late check-out until 4pm costs N15,000 if the room is free.
- Breakfast is included for every room, 6:30am to 10:30am.
- Pool: 8am to 8pm, free for guests. Gym: open 24 hours.
- Parking: free, with security. Power: 24 hours, with backup.
- Wi-Fi: free in all rooms.
- Airport pickup: N25,000 each way. Reception arranges it.
- Children under 12 stay free in a parent's room.
- Pets are not allowed.
- Holds: a room is held without payment until 6pm on the check-in day.
- Payment: at reception by card, transfer or cash.
`.trim();

export type RoomType = "standard" | "deluxe" | "family";

export const ROOMS: Record<RoomType, { label: string; price: number; sleeps: number; count: number; note: string }> = {
  standard: { label: "Standard room", price: 65000, sleeps: 2, count: 6, note: "queen bed" },
  deluxe: { label: "Deluxe room", price: 95000, sleeps: 2, count: 4, note: "king bed, pool view, balcony" },
  family: { label: "Family suite", price: 150000, sleeps: 5, count: 2, note: "two bedrooms and a sitting room" },
};

const DAY = 86_400_000;

export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function nightsBetween(checkIn: string, checkOut: string): string[] {
  const count = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / DAY);
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(checkIn, i));
}

export function weekday(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

// Invented occupancy for the demo. It depends only on the date, so answers stay consistent.
export function alreadyTaken(type: RoomType, night: string): number {
  const n = Math.floor(Date.parse(`${night}T00:00:00Z`) / DAY);
  const weekend = ["Friday", "Saturday"].includes(weekday(night));
  if (type === "standard") return (n % 4) + (weekend ? 2 : 0);
  if (type === "deluxe") return (n % 3) + (weekend ? 1 : 0);
  return n % 5 === 0 ? 2 : weekend ? 1 : 0;
}

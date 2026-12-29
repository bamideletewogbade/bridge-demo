"use client";

import { useState } from "react";
import { ROOMS, type RoomType } from "@/lib/hotel";
import type { Chat } from "@/lib/types";
import type { Pending } from "./use-demo";
import { useStickToBottom } from "./use-stick-to-bottom";

const STARTERS = [
  "Do you have a room for 2 on Friday?",
  "What time is check-in?",
  "The AC in room 204 isn't working",
  "I'd like to speak to someone",
];

const ROOM_IMAGES: Record<RoomType, string> = {
  standard: "/rooms/standard.jpg",
  deluxe: "/rooms/deluxe.jpg",
  family: "/rooms/family.jpg",
};

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function GuestChat({
  chat,
  pending,
  showRooms,
  onCloseRooms,
  onSend,
}: {
  chat: Chat;
  pending: Pending | null;
  showRooms: boolean;
  onCloseRooms: () => void;
  onSend: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");

  const mine = pending?.chatId === chat.id ? pending : null;
  const saved = mine && chat.messages.some((m) => m.role === "guest" && m.id > mine.afterId);
  const typing = chat.status === "bot" && (chat.busy || Boolean(mine));
  const blocked = typing || Boolean(mine);

  const log = useStickToBottom(chat.messages.length, typing, mine);

  const submit = async (value: string) => {
    if (!value.trim() || blocked) return;
    setText("");
    onCloseRooms();
    if (!(await onSend(value))) setText(value);
  };

  const roomsStrip = (
    <div className="room-gallery" aria-label="Hotel rooms">
      {(Object.entries(ROOMS) as [RoomType, (typeof ROOMS)[RoomType]][]).map(([type, room]) => (
        <article key={type} className="room-card">
          <img src={ROOM_IMAGES[type]} alt={`${room.label} at Palmview Hotel`} loading="lazy" />
          <div className="room-card-body">
            <div className="room-card-head">
              <strong>{room.label}</strong>
              <span>₦{room.price.toLocaleString("en-NG")}</span>
            </div>
            <p>Sleeps {room.sleeps} · {room.note}</p>
            <button
              type="button"
              className="room-ask"
              disabled={blocked}
              onClick={() => submit(`Is the ${room.label} available for Friday?`)}
            >
              Check availability
            </button>
          </div>
        </article>
      ))}
    </div>
  );

  return (
    <>
      {showRooms && <div className="rooms-drawer">{roomsStrip}</div>}
      <div className="log" ref={log} role="log" aria-label="Guest chat">
        {!chat.messages.length && !mine && (
          <div className="starters">
            {!showRooms && roomsStrip}
            <p>You are the guest. Ask anything, or start with one of these.</p>
            {STARTERS.map((s) => (
              <button key={s} onClick={() => submit(s)}>{s}</button>
            ))}
          </div>
        )}
        {chat.messages.map((m) =>
          m.role === "system" ? (
            <div key={m.id} className="notice">{m.text}</div>
          ) : (
            <div key={m.id} className={`bubble ${m.role === "guest" ? "out" : "in"}`}>
              {m.role === "staff" && <b>Ada, reception</b>}
              {m.text}
              <time>{time(m.at)}</time>
            </div>
          ),
        )}
        {mine && !saved && <div className="bubble out">{mine.text}</div>}
        {typing && <div className="bubble in typing" aria-label="Assistant is typing"><i /><i /><i /></div>}
        {chat.status === "needs_human" && <div className="notice">Waiting for reception. Open the desk and take over this chat.</div>}
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message" aria-label="Message the hotel" maxLength={500} />
        <button disabled={!text.trim() || blocked} aria-label="Send">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 12 20 4l-5 16-3.5-6.5z" fill="currentColor" /></svg>
        </button>
      </form>
    </>
  );
}

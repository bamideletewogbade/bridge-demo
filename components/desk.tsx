"use client";

import { useState } from "react";
import type { Booking, Chat, Message, State, Ticket } from "@/lib/types";
import { useStickToBottom } from "./use-stick-to-bottom";

type Act = (action: string, id: string, text?: string) => Promise<boolean>;

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const STATUS = { bot: "Assistant", needs_human: "Needs you", human: "With you" } as const;
const STEPS: Record<string, string> = {
  check_rooms: "checked rooms", hold_room: "held a room", cancel_hold: "cancelled a hold", create_ticket: "logged a request", call_human: "called reception",
};

function TraceLine({ message }: { message: Message }) {
  const t = message.trace;
  if (!t) return null;
  if (t.error) return <div className="trace bad">{t.error}</div>;
  const cost = t.model === "stand-in" ? "no cost" : t.cost === null ? "cost unknown" : t.cost < 0.01 ? "under ₦0.01" : `about ₦${t.cost.toFixed(2)}`;
  return (
    <details className="trace">
      <summary>
        {t.steps.length ? t.steps.map((s) => (s.ok ? STEPS[s.tool] ?? s.tool : `${s.tool} refused`)).join(", ") : "answered from hotel facts"}
      </summary>
      <p>{t.model}, {(t.ms / 1000).toFixed(1)}s, {cost}</p>
      {t.steps.map((s, i) => <code key={i}>{s.tool} {s.args}</code>)}
    </details>
  );
}

function Thread({ chat, act }: { chat: Chat; act: Act }) {
  const [text, setText] = useState("");
  const [working, setWorking] = useState(false);
  const log = useStickToBottom(chat.messages.length, chat.busy);

  const go = async (action: string, value?: string) => {
    setWorking(true);
    const ok = await act(action, chat.id, value);
    setWorking(false);
    return ok;
  };

  return (
    <section className="thread" aria-label={`Chat with ${chat.name}`}>
      <header>
        <div>
          <h2>{chat.name}</h2>
          <p>{chat.channel === "whatsapp" ? "WhatsApp" : "Website"}{chat.sample && ", sample chat"}</p>
        </div>
        {chat.status === "human" ? (
          !chat.sample && <button className="btn" disabled={working} onClick={() => go("hand_back")}>Hand back</button>
        ) : (
          <button className="btn primary" disabled={working} onClick={() => go("take_over")}>Take over</button>
        )}
      </header>
      {chat.status === "needs_human" && chat.reason && <p className="reason">{chat.reason}</p>}
      <div className="log" ref={log} role="log">
        {!chat.messages.length && <p className="empty">No messages yet. Send one as the guest and it shows here.</p>}
        {chat.messages.map((m) =>
          m.role === "system" ? (
            <div key={m.id} className="notice">{m.text}</div>
          ) : (
            <div key={m.id} className={`row ${m.role}`}>
              <div className={`bubble ${m.role === "guest" ? "in" : "out"}`}>{m.text}</div>
              {m.role === "bot" && <TraceLine message={m} />}
            </div>
          ),
        )}
        {chat.busy && <p className="empty">Assistant is replying</p>}
      </div>
      {chat.status === "human" ? (
        <form className="composer" onSubmit={async (e) => {
          e.preventDefault();
          if (text.trim() && !working && (await go("reply", text))) setText("");
        }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply as Ada, reception" aria-label="Reply as reception" maxLength={500} />
          <button className="btn primary" disabled={!text.trim() || working}>Reply</button>
        </form>
      ) : (
        <p className="foot">{chat.status === "bot" ? "The assistant is handling this chat." : "The assistant has stopped. Take over to reply."}</p>
      )}
    </section>
  );
}

function Bookings({ items, act }: { items: Booking[]; act: Act }) {
  return (
    <section className="cards" aria-label="Bookings">
      <h2>Bookings{items.length > 0 && ` (${items.length})`}</h2>
      {!items.length && <p className="empty">Rooms held in chat show here.</p>}
      {items.map((b) => (
        <article key={b.ref} className={b.status}>
          <h3>{b.name}</h3>
          <p>{b.room}, {b.guests} {b.guests === 1 ? "guest" : "guests"}<br />{day(b.checkIn)} to {day(b.checkOut)}</p>
          <p className="total">{naira(b.total)}</p>
          <footer>
            <span>{b.ref}</span>
            {b.status === "held" ? <button className="btn small" onClick={() => act("confirm_booking", b.ref)}>Confirm</button> : <span>{b.status === "confirmed" ? "Confirmed" : "Cancelled"}</span>}
          </footer>
        </article>
      ))}
    </section>
  );
}

function Tickets({ items, act }: { items: Ticket[]; act: Act }) {
  return (
    <section className="cards" aria-label="Requests">
      <h2>Room requests{items.length > 0 && ` (${items.length})`}</h2>
      {!items.length && <p className="empty">Problems and requests from guests show here.</p>}
      {items.map((t) => (
        <article key={t.ref} className={t.status}>
          <h3>Room {t.room}</h3>
          <p>{t.detail}</p>
          <footer>
            <span>{t.ref}</span>
            {t.status === "open" ? <button className="btn small" onClick={() => act("close_ticket", t.ref)}>Mark done</button> : <span>Done</span>}
          </footer>
        </article>
      ))}
    </section>
  );
}

export function Desk({ state, selected, onSelect, act }: { state: State; selected: string; onSelect: (id: string) => void; act: Act }) {
  const chat = state.chats.find((c) => c.id === selected) ?? state.chats[0];
  const chats = state.chats.filter((c) => c.messages.length || c.id === chat.id);
  return (
    <div className="desk-grid">
      <nav className="chats" aria-label="Chats">
        {chats.map((c) => (
          <button key={c.id} className={c.id === chat.id ? "on" : ""} aria-current={c.id === chat.id} onClick={() => onSelect(c.id)}>
            <strong>{c.name}</strong>
            <span className={`status ${c.status}`}>{STATUS[c.status]}</span>
            <em>{c.messages.filter((m) => m.role !== "system").at(-1)?.text ?? "No messages yet"}</em>
          </button>
        ))}
      </nav>
      <Thread key={chat.id} chat={chat} act={act} />
      <aside>
        <Bookings items={state.bookings} act={act} />
        <Tickets items={state.tickets} act={act} />
      </aside>
    </div>
  );
}

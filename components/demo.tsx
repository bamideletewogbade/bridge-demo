"use client";

import { useState } from "react";
import type { Chat } from "@/lib/types";
import { AboutModal } from "./about";
import { Desk } from "./desk";
import { GuestChat } from "./guest";
import { useDemo } from "./use-demo";

export function Demo() {
  const { state, pending, error, clearError, send, desk, reset } = useDemo();
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"guest" | "desk">("guest");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showRooms, setShowRooms] = useState(false);

  if (!state) {
    return (
      <main className="loading" aria-busy={!error}>
        <div className="loading-card">
          <div className="loading-mark" aria-hidden="true">
            <span className="loading-ring" />
            <span className="loading-dot" />
          </div>
          <h1 className="loading-title">{error ? "Unable to connect" : "Bridge Demo"}</h1>
          <p className="loading-sub">{error ?? "Palmview Hotel support agent"}</p>
          {!error && (
            <div className="loading-bar" aria-hidden="true">
              <span />
            </div>
          )}
        </div>
      </main>
    );
  }

  const guestChat = state.chats.find((c) => c.channel === "whatsapp" && !c.sample)!;
  const waiting = state.chats.some((c) => c.status === "needs_human" && !c.sample);
  const sessionCost = state.chats
    .flatMap((c) => c.messages)
    .reduce((sum, m) => sum + (m.trace?.cost ?? 0), 0);
  const guest = (
    <GuestChat
      key={guestChat.id}
      chat={guestChat}
      pending={pending}
      showRooms={showRooms}
      onCloseRooms={() => setShowRooms(false)}
      onSend={(text) => send(guestChat.id, text)}
    />
  );

  return (
    <main className={`demo show-${view}`}>
      <nav className="views" aria-label="View">
        <button aria-pressed={view === "guest"} onClick={() => setView("guest")}>Guest (WhatsApp)</button>
        <button aria-pressed={view === "desk"} onClick={() => setView("desk")}>Reception{waiting && <i aria-label="needs attention" />}</button>
      </nav>

      <section className="stage" aria-label="Guest side">
        <div className="phone">
          <header>
            <span className="avatar" aria-hidden="true">P</span>
            <div className="phone-title"><b>Palmview Hotel</b><small>{guestChat.status === "human" ? "Ada, reception" : "WhatsApp Business"}</small></div>
            <button
              className={`rooms-toggle ${showRooms ? "on" : ""}`}
              aria-pressed={showRooms}
              onClick={() => setShowRooms((v) => !v)}
            >
              Rooms
            </button>
          </header>
          {guest}
        </div>
        <p className="note">
          Demo hotel, simulated WhatsApp. Replies in clear English.{" "}
          <button className="note-link" onClick={() => setAboutOpen(true)}>How it works</button>
        </p>
      </section>

      <section className="desk" aria-label="Reception side">
        <header className="desk-top">
          <div className="desk-title">
            <h1>Palmview reception</h1>
            <p className="desk-sub">WhatsApp support agent on Bridge · <code>gpt-6-luna</code> with <code>claude-haiku-5-5</code> fallback</p>
          </div>
          <div className="desk-actions">
            <span className={state.live ? "live" : "live off"}>
              {state.live ? "AI by Bridge" : "Scripted replies: add a Bridge key"}
              {sessionCost > 0 && ` · ${sessionCost < 0.01 ? "<₦0.01" : `₦${sessionCost.toFixed(2)}`}`}
            </span>
            <button className="btn" onClick={() => setAboutOpen(true)}>About &amp; models</button>
            <button className="btn" onClick={async () => { if (await reset()) setSelected(""); }}>Start over</button>
          </div>
        </header>
        <Desk state={state} selected={selected || guestChat.id} onSelect={setSelected} act={desk} />
      </section>

      <AboutModal open={aboutOpen} live={state.live} sessionCost={sessionCost} onClose={() => setAboutOpen(false)} />

      {error && <div className="toast" role="alert">{error}<button onClick={clearError} aria-label="Dismiss">Close</button></div>}
    </main>
  );
}

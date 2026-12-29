"use client";

import { useEffect, useRef } from "react";

type Props = {
  open: boolean;
  live: boolean;
  sessionCost: number;
  onClose: () => void;
};

const TOOLS = [
  { name: "check_rooms", desc: "Real-time availability & Naira totals" },
  { name: "hold_room", desc: "Creates PV-xxxxx hold until 6pm" },
  { name: "cancel_hold", desc: "Cancels an active hold by ref" },
  { name: "create_ticket", desc: "Logs RQ-xxxxx room/maintenance issue" },
  { name: "call_human", desc: "Flags chat & hands off to reception" },
];

const CHOICES = [
  {
    title: "Server-side truth",
    desc: "Availability, Naira totals, and booking refs are computed and Zod-validated on the server — the LLM never invents prices.",
  },
  {
    title: "People win",
    desc: "If reception takes over while the AI is thinking, the AI reply is dropped. API errors or credit limits also hand off cleanly.",
  },
  {
    title: "Prompt caching",
    desc: "Static hotel facts sit at the top of the system prompt and each chat sends X-Session-Id to Bridge.",
  },
  {
    title: "Lagos hospitality",
    desc: "Tailored for a Lekki Phase 1 hotel with Naira pricing, 6pm hold rules, and clear English replies.",
  },
];

export function AboutModal({ open, live, sessionCost, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="about-dialog"
      aria-labelledby="about-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="about-card">
        <header className="about-hero">
          <div>
            <div className="about-badges">
              <span className="about-eyebrow">Built on Bridge by Wekoya</span>
              <span className={`about-status ${live ? "live" : "off"}`}>
                <i aria-hidden="true" />
                {live ? "Live Bridge API" : "Scripted stand-in"}
              </span>
            </div>
            <h2 id="about-title">Palmview Hotel support agent</h2>
            <p className="about-lead">
              A WhatsApp support assistant for a Lagos hotel. Guests message on{" "}
              <strong>WhatsApp</strong> to check availability, hold bookings, or report room
              issues — routed to one live reception desk.
            </p>
          </div>
          <button className="about-close" onClick={onClose} aria-label="Close about dialog">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="about-body">
          <section>
            <h3>Models &amp; routing</h3>
            <div className="model-flow">
              <div className="model-card primary">
                <div className="model-head">
                  <strong>gpt-6-luna</strong>
                  <span>Primary</span>
                </div>
                <p>
                  Low-cost (₦176.66/M in · ₦883.30/M out) with reliable tool calling and{" "}
                  <code>reasoning_effort: &quot;low&quot;</code> for fast 1–2s replies.
                </p>
              </div>
              <div className="model-arrow" aria-hidden="true" title="Automatic fallback on 5xx or connection error">
                <span>5xx fallback</span>
                <svg viewBox="0 0 24 24" width="18" height="18">
                  <path d="M5 12h14m-5-5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="model-card">
                <div className="model-head">
                  <strong>claude-haiku-5-5</strong>
                  <span>Fallback</span>
                </div>
                <p>
                  Similar price tier (₦160.60/M in · ₦803.00/M out) from a different provider.
                  Takes over automatically if primary is unavailable.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h3>Sensible engineering choices</h3>
            <div className="choice-grid">
              {CHOICES.map((c) => (
                <div key={c.title} className="choice-card">
                  <strong>{c.title}</strong>
                  <p>{c.desc}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3>5 server-checked tools</h3>
            <div className="tool-pills">
              {TOOLS.map((t) => (
                <div key={t.name} className="tool-pill">
                  <code>{t.name}</code>
                  <span>{t.desc}</span>
                </div>
              ))}
            </div>
          </section>

          <footer className="about-foot">
            <span>
              Endpoint: <code>wekoya-api.wekoya.tech/v1</code>
            </span>
            <span>
              Session AI cost:{" "}
              <strong>
                {sessionCost === 0
                  ? "₦0.00"
                  : sessionCost < 0.01
                    ? "under ₦0.01"
                    : `₦${sessionCost.toFixed(2)}`}
              </strong>
            </span>
          </footer>
        </div>
      </div>
    </dialog>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { State } from "@/lib/types";

export type Pending = { chatId: string; text: string; afterId: number };

async function post(path: string, data: object) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Something went wrong. Please try again.");
}

export function useDemo() {
  const [state, setState] = useState<State | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const ticket = ++latest.current;
    const response = await fetch("/api/state", { cache: "no-store" });
    if (response.status === 401) {
      await post("/api/session", {});
      return;
    }
    if (!response.ok) throw new Error("Can't load the demo. Retrying.");
    const next = await response.json();
    if (ticket === latest.current) setState(next); // Ignore answers that arrive out of order.
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let failing = false;
    const tick = async () => {
      if (!document.hidden) {
        try {
          await refresh();
          if (failing) setError(null);
          failing = false;
        } catch (e) {
          failing = true;
          setError(e instanceof Error ? e.message : "Can't reach the demo. Retrying.");
        }
      }
      if (!stopped) timer = setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const run = useCallback(
    async (work: () => Promise<void>) => {
      setError(null);
      try {
        await work();
        await refresh();
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
        return false;
      }
    },
    [refresh],
  );

  const send = async (chatId: string, text: string) => {
    const chat = state?.chats.find((c) => c.id === chatId);
    setPending({ chatId, text, afterId: chat?.messages.at(-1)?.id ?? 0 });
    const ok = await run(() => post("/api/message", { conversationId: chatId, text }));
    setPending(null);
    return ok;
  };

  const desk = (action: string, id: string, text?: string) => run(() => post("/api/desk", { action, id, text }));
  const reset = () => run(() => post("/api/session", { reset: true }));

  return { state, pending, error, clearError: () => setError(null), send, desk, reset };
}

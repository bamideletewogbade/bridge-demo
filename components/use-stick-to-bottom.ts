import { useEffect, useRef } from "react";

/** Keeps a chat log at its newest message, including when a hidden tab is shown again. */
export function useStickToBottom(...changes: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  // The braces matter: some browsers return a promise from scrollTo, and an effect must not return one.
  const toEnd = () => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  };
  useEffect(toEnd, changes);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(toEnd);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return ref;
}

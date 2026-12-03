"use client";

import { useEffect, useState } from "react";

/** Reveals `text` one character every `speedMs` (restarts when the text changes). */
export function useTypewriter(text: string, speedMs = 18): string {
  const [shown, setShown] = useState("");
  useEffect(() => {
    let i = 0;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const steps = Math.floor((now - last) / speedMs);
      if (steps > 0) {
        i = Math.min(text.length, i + steps);
        last = now;
        setShown(text.slice(0, i));
      }
      if (i < text.length) raf = requestAnimationFrame(tick);
    };
    setShown("");
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, speedMs]);
  return shown;
}

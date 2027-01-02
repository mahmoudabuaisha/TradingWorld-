"use client";
import { useEffect, useState } from "react";

/** The moment, refreshed every `every` ms. Undefined on the server and until the first paint. */
export function useNow(every = 1000) {
  const [now, set] = useState<number>();
  useEffect(() => {
    set(Date.now());
    const t = setInterval(() => set(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

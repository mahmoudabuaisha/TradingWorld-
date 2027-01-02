"use client";
import { useEffect, useState } from "react";

/** Room for a second column beside a table. */
export function useWide(query = "(min-width: 1280px)") {
  const [wide, set] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const f = () => set(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return wide;
}

"use client";
import { useEffect, useState } from "react";

/** Whether the browser has a network. True until the browser says otherwise. */
export function useOnline() {
  const [online, set] = useState(true);
  useEffect(() => {
    const f = () => set(navigator.onLine);
    f();
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  return online;
}

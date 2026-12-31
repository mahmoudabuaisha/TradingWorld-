"use client";
import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** One value kept in the page's address, so a link or the search opens the same item. */
export function useParam(name: string): [string | undefined, (v: string | undefined) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const set = useCallback(
    (v: string | undefined) => {
      const p = new URLSearchParams(window.location.search);
      if (v === undefined) p.delete(name);
      else p.set(name, v);
      const q = p.toString();
      router.replace(q ? `${path}?${q}` : path, { scroll: false });
    },
    [name, path, router],
  );
  return [params.get(name) ?? undefined, set];
}

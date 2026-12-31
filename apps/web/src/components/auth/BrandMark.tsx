import { useId } from "react";

/** The brand shown on the sign-in screen. One place to change it. */
export const BRAND = "TraderWorld";

/** The winged TW monogram, in the gold of the sign-in screen. */
export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={(size * 34) / 50} viewBox="0 0 50 34" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x2=".85" y2="1">
          <stop stopColor="#fae29b" />
          <stop offset=".43" stopColor="#e7b95e" />
          <stop offset=".7" stopColor="#d4af37" />
          <stop offset="1" stopColor="#a96c22" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M0 0H23V5H9L18 21V8H23V26L19 34ZM26 0H50L34 26L33 20L41 5H26ZM26 8H31V28L29 34L26 28Z" />
      <path fill="#ffedbb" fillOpacity=".66" d="M0 0H23V1H1ZM26 0H50L49.35 1H26Z" />
    </svg>
  );
}

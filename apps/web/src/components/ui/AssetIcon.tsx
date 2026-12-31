import { useId } from "react";
import { findInstrument } from "@tradingworld/shared";

type Metal = [light: string, mid: string, dark: string, edge: string];
const GOLD: Metal = ["#fff3c4", "#d9a93a", "#7a5514", "#4d350b"];
const SILVER: Metal = ["#ffffff", "#b9c0c8", "#666e78", "#3c424a"];
const BRONZE: Metal = ["#ffd9b0", "#c98242", "#6b3a16", "#40220c"];
const BLUE: Metal = ["#d5e5ff", "#5b7fc4", "#24407d", "#152750"];
const COINS: Record<string, { sign: string; metal: Metal }> = {
  BTC: { sign: "₿", metal: ["#ffe9b8", "#f0a02c", "#8a4f08", "#5a3204"] },
  ETH: { sign: "Ξ", metal: SILVER },
  EUR: { sign: "€", metal: GOLD },
  USD: { sign: "$", metal: GOLD },
  GBP: { sign: "£", metal: SILVER },
  JPY: { sign: "¥", metal: BRONZE },
  AUD: { sign: "A$", metal: GOLD },
  CAD: { sign: "C$", metal: SILVER },
  CHF: { sign: "Fr", metal: SILVER },
  NZD: { sign: "N$", metal: BRONZE },
};
function Coin({
  id,
  sign,
  metal,
  cx = 32,
  cy = 31,
  r = 26,
}: {
  id: string;
  sign: string;
  metal: Metal;
  cx?: number;
  cy?: number;
  r?: number;
}) {
  const [l, m, d, e] = metal;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}r`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor={l} />
          <stop offset="0.35" stopColor={m} />
          <stop offset="0.62" stopColor={d} />
          <stop offset="0.82" stopColor={m} />
          <stop offset="1" stopColor={d} />
        </linearGradient>
        <radialGradient id={`${id}f`} cx="0.35" cy="0.28" r="0.85">
          <stop offset="0" stopColor={l} />
          <stop offset="0.42" stopColor={m} />
          <stop offset="1" stopColor={d} />
        </radialGradient>
      </defs>
      <ellipse cx={cx + 1.4} cy={cy + 3} rx={r} ry={r} fill={e} />
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}r)`} />
      <circle cx={cx} cy={cy} r={r * 0.96} fill="none" stroke={e} strokeOpacity="0.55" strokeWidth={r * 0.08} strokeDasharray="1.1 1.7" />
      <circle cx={cx} cy={cy} r={r * 0.79} fill={`url(#${id}f)`} stroke={d} strokeWidth={r * 0.045} />
      <g fontFamily="Space Grotesk, sans-serif" fontWeight="700" textAnchor="middle" fontSize={r * (sign.length > 1 ? 0.72 : 1.05)}>
        <text x={cx + 0.9} y={cy + r * 0.36 + 0.9} fill={l} fillOpacity="0.75">
          {sign}
        </text>
        <text x={cx} y={cy + r * 0.36} fill={e}>
          {sign}
        </text>
      </g>
      <path
        d={`M${cx - r * 0.72} ${cy - r * 0.28}A${r * 0.78} ${r * 0.78} 0 0 1 ${cx + r * 0.1} ${cy - r * 0.77}`}
        stroke="#fff"
        strokeOpacity="0.65"
        strokeWidth={r * 0.07}
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
}
function Ingots({ id, metal }: { id: string; metal: Metal }) {
  const [l, m, d, e] = metal;
  const bar = (x: number, y: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y})`}>
      <path d="M6 0h20l6 17H0z" fill={`url(#${id}a)`} />
      <path d="M26 0l5-3.4 6.2 16.2L32 17z" fill={d} />
      <path d="M6 0l5-3.4h20L26 0z" fill={l} />
      <path d="M8.6 4h14.8l3 9H5.8z" fill="none" stroke={e} strokeOpacity="0.4" strokeWidth="1" />
      <path d="M6.8 1h9L10.6 16H1.6z" fill="#fff" fillOpacity="0.22" />
    </g>
  );
  return (
    <g>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={l} />
          <stop offset="0.42" stopColor={m} />
          <stop offset="1" stopColor={d} />
        </linearGradient>
      </defs>
      {bar(-1, 38, 1)}
      {bar(27, 38, 2)}
      {bar(13, 19, 3)}
    </g>
  );
}
function Barrel({ id }: { id: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}b`} x1="0" x2="1">
          <stop offset="0" stopColor="#0c0c0c" />
          <stop offset="0.22" stopColor="#6d6d6d" />
          <stop offset="0.38" stopColor="#2c2c2c" />
          <stop offset="1" stopColor="#050505" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" x2="1">
          <stop offset="0" stopColor="#6b4a10" />
          <stop offset="0.24" stopColor="#ffe9a6" />
          <stop offset="0.5" stopColor="#d4a637" />
          <stop offset="1" stopColor="#59400e" />
        </linearGradient>
      </defs>
      <path d="M12 10v43c0 4 9 7 20 7s20-3 20-7V10z" fill={`url(#${id}b)`} />
      {[21, 38, 53].map((y) => (
        <path key={y} d={`M11 ${y}c0 4 9.4 7 21 7s21-3 21-7v3.4c0 4-9.4 7-21 7s-21-3-21-7z`} fill={`url(#${id}g)`} />
      ))}
      <ellipse cx="32" cy="10" rx="21" ry="7" fill={`url(#${id}g)`} />
      <ellipse cx="32" cy="9.6" rx="17.6" ry="5.2" fill="#161616" />
      <ellipse cx="25" cy="9" rx="3.4" ry="1.4" fill={`url(#${id}g)`} />
      <path d="M32 36c4 5 5.6 7.4 5.6 10a5.6 5.6 0 0 1-11.2 0c0-2.6 1.6-5 5.6-10z" fill={`url(#${id}g)`} />
    </g>
  );
}
function IndexBars({ id }: { id: string }) {
  const bar = (x: number, h: number) => (
    <g key={x}>
      <path d={`M${x} ${56 - h}h9v${h}h-9z`} fill={`url(#${id}i)`} />
      <path d={`M${x + 9} ${56 - h}l4-3v${h}l-4 3z`} fill={BLUE[2]} />
      <path d={`M${x} ${56 - h}l4-3h9l-4 3z`} fill="#eaf1ff" />
    </g>
  );
  return (
    <g>
      <defs>
        <linearGradient id={`${id}i`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BLUE[0]} />
          <stop offset="0.5" stopColor={BLUE[1]} />
          <stop offset="1" stopColor={BLUE[3]} />
        </linearGradient>
      </defs>
      {bar(5, 16)}
      {bar(20, 26)}
      {bar(35, 36)}
      <path d="M6 34 24 23l10 5L55 8" stroke="#e6c36c" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M46 7h10v10" stroke="#e6c36c" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
/** Small metallic marks of the markets: bars for metals, coins for currencies, a barrel for oil, columns for indices. */
export function AssetIcon({ symbol, size = 32, className }: { symbol: string; size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  const i = findInstrument(symbol);
  const base = i?.base ?? "";
  const quote = i?.quote ?? "USD";
  let art;
  if (base === "XAU") art = <Ingots id={id} metal={GOLD} />;
  else if (base === "XAG") art = <Ingots id={id} metal={SILVER} />;
  else if (/OIL|WTI|BRENT|XTI|XBR/.test(symbol)) art = <Barrel id={id} />;
  else if (i?.assetClass === "crypto") art = <Coin id={id} {...(COINS[base] ?? { sign: base.slice(0, 1) || "?", metal: GOLD })} />;
  else if (i?.assetClass === "forex")
    art = (
      <>
        <Coin id={`${id}q`} {...(COINS[quote] ?? { sign: quote.slice(0, 1), metal: SILVER })} cx={43} cy={41} r={17} />
        <Coin id={id} {...(COINS[base] ?? { sign: base.slice(0, 1), metal: GOLD })} cx={24} cy={24} r={21} />
      </>
    );
  else art = <IndexBars id={id} />;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={`flex-none ${className ?? ""}`} aria-hidden="true">
      {art}
    </svg>
  );
}

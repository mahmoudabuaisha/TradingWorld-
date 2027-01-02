"use client";
import { useEffect, useRef, useState } from "react";
import { fmt, useDates } from "./kit";

/** A line of results over time. Hover or arrow keys read a point; the axis states its unit. */
export function LineChart({
  points,
  height = 180,
  unit = "",
  zero = false,
  label,
  from,
}: {
  /** t in milliseconds */
  points: { t: number; value: number }[];
  height?: number;
  unit?: string;
  zero?: boolean;
  label: string;
  /** a part of the line that stands apart, from this point to the end */
  from?: { at: number; label: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [at, setAt] = useState<number>();
  const d = useDates();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => setW(Math.max(200, e!.contentRect.width)));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  if (points.length < 2) return null;
  const padR = 58;
  const [padT, padB] = [10, 22];
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals, ...(zero ? [0] : []));
  let hi = Math.max(...vals, ...(zero ? [0] : []));
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const x = (i: number) => (i / (points.length - 1)) * (w - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (height - padT - padB);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const cur = at === undefined ? undefined : points[at];
  const ticks = [hi, (hi + lo) / 2, lo];
  const pick = (cx: number) => {
    const r = ref.current!.getBoundingClientRect();
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((cx - r.left) / (w - padR)) * (points.length - 1)))));
  };
  return (
    <div
      ref={ref}
      dir="ltr"
      className="relative w-full outline-offset-4"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={points.length - 1}
      aria-valuenow={at ?? points.length - 1}
      aria-valuetext={`${fmt((cur ?? points.at(-1)!).value)} ${unit}`}
      tabIndex={0}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerLeave={() => setAt(undefined)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          setAt((a) => Math.max(0, Math.min(points.length - 1, (a ?? points.length - 1) + (e.key === "ArrowRight" ? 1 : -1))));
        }
      }}
    >
      <svg width={w} height={height} className="block overflow-visible">
        {from && (
          <>
            <rect
              x={x(from.at)}
              y={0}
              width={Math.max(0, w - padR - x(from.at))}
              height={height - padB}
              fill="var(--hover)"
              opacity={0.6}
            />
            <text x={x(from.at) + 8} y={14} fontSize={12} fill="var(--ink-2)">
              {from.label}
            </text>
          </>
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={0} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--hair)" strokeDasharray="2 4" />
            <text x={w - padR + 8} y={y(t) + 4} fontSize={12} fill="var(--ink-3)">
              {fmt(t, Math.abs(hi) < 100 ? 2 : 0)}
            </text>
          </g>
        ))}
        <path
          d={`${path}L${x(points.length - 1)} ${height - padB}L0 ${height - padB}Z`}
          fill="color-mix(in srgb, var(--ink) 7%, transparent)"
        />
        <path d={path} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" />
        {cur && (
          <>
            <line x1={x(at!)} x2={x(at!)} y1={padT} y2={height - padB} stroke="var(--rule)" />
            <circle cx={x(at!)} cy={y(cur.value)} r={4} fill="var(--ink)" stroke="var(--field)" strokeWidth={2} />
          </>
        )}
        <text x={0} y={height - 5} fontSize={12} fill="var(--ink-3)" style={{ unicodeBidi: "plaintext" }}>
          {d.date(points[0]!.t)}
        </text>
        <text x={w - padR} y={height - 5} fontSize={12} fill="var(--ink-3)" textAnchor="end" style={{ unicodeBidi: "plaintext" }}>
          {d.date(points.at(-1)!.t)}
        </text>
      </svg>
      {cur && (
        <div
          className="float pointer-events-none absolute top-0 whitespace-nowrap px-2 py-1 text-xs"
          style={{ left: Math.min(Math.max(0, x(at!) - 50), w - 150) }}
        >
          <b>
            {fmt(cur.value)} {unit}
          </b>
          <span className="ms-2 text-ink-3">{d.date(cur.t)}</span>
        </div>
      )}
    </div>
  );
}
export function Spark({ values, w = 96, h = 30 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return null;
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const p = values
    .map(
      (v, i) =>
        `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`,
    )
    .join("");
  return (
    <svg width={w} height={h} aria-hidden="true" className="block" style={{ direction: "ltr" }}>
      <path
        d={p}
        fill="none"
        stroke={values.at(-1)! >= values[0]! ? "var(--up)" : "var(--down)"}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function Ring({ value, size = 92, label }: { value: number | null; size?: number; label?: string }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div
      className="relative grid flex-none place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? ""} ${value === null ? "—" : `${Math.round(v)}%`}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--hover)" strokeWidth={7} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={`${(c * v) / 100} ${c}`}
        />
      </svg>
      <span className="num absolute text-lg font-semibold">{value === null ? "—" : `${Math.round(v)}%`}</span>
    </div>
  );
}

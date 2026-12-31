/** Small shared maths. Position sizing lives in risk.ts, statistics in performance.ts. */

/** R-multiple realised on a closed trade. */
export function realizedR(entry: number, stopLoss: number, exit: number, direction: "long" | "short"): number {
  const risk = Math.abs(entry - stopLoss);
  if (risk === 0) return 0;
  const pnl = direction === "long" ? exit - entry : entry - exit;
  return round(pnl / risk, 2);
}

export function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export type CalcStep = { ar: string; en: string };
export interface CalcResult {
  value: number;
  steps: CalcStep[];
}
/** Percent change from a to b. Undefined when a is zero: there is no such percentage. */
export function percentChange(a: number, b: number): CalcResult | undefined {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0) return undefined;
  const value = round(((b - a) / Math.abs(a)) * 100, 4);
  return {
    value,
    steps: [{ ar: `(${b} − ${a}) ÷ ${Math.abs(a)} × 100 = ${value}%`, en: `(${b} − ${a}) ÷ ${Math.abs(a)} × 100 = ${value}%` }],
  };
}
/** The gain needed to get back after losing `lossPercent`: 20% down needs 25% up. */
export function recoveryPercent(lossPercent: number): CalcResult | undefined {
  if (!(lossPercent >= 0) || lossPercent >= 100) return undefined;
  const left = 100 - lossPercent;
  const value = round((lossPercent / left) * 100, 4);
  return {
    value,
    steps: [
      { ar: `من 100 يبقى ${round(left, 4)}`, en: `Of 100, ${round(left, 4)} is left` },
      { ar: `${lossPercent} ÷ ${round(left, 4)} × 100 = ${value}%`, en: `${lossPercent} ÷ ${round(left, 4)} × 100 = ${value}%` },
    ],
  };
}
/** Volume-weighted average price. */
export function averagePrice(fills: { price: number; size: number }[]): CalcResult | undefined {
  const ok = fills.filter((f) => f.price > 0 && f.size > 0);
  const size = ok.reduce((s, f) => s + f.size, 0);
  if (!size) return undefined;
  const sum = ok.reduce((s, f) => s + f.price * f.size, 0);
  const value = round(sum / size, 6);
  return {
    value,
    steps: [
      {
        ar: `مجموع (السعر × الحجم) ${round(sum, 4)} ÷ ${round(size, 6)} = ${value}`,
        en: `Σ(price × size) ${round(sum, 4)} ÷ ${round(size, 6)} = ${value}`,
      },
    ],
  };
}

/**
 * A calculator expression: + − × ÷ ^ % √ and brackets. A parser, not eval: nothing but numbers and these signs is
 * understood. `%` divides the number before it by 100. Division by zero is an error, not Infinity.
 */
export function evaluateExpression(
  src: string,
): { ok: true; value: number } | { ok: false; error: "EMPTY" | "SYNTAX" | "DIVIDE_BY_ZERO" | "DOMAIN" } {
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,/g, "").replace(/sqrt/gi, "√").replace(/\s+/g, "");
  if (!s) return { ok: false, error: "EMPTY" };
  let i = 0;
  class CalcError extends Error {
    constructor(public code: "SYNTAX" | "DIVIDE_BY_ZERO" | "DOMAIN") {
      super(code);
    }
  }
  const expr = (): number => {
    let v = term();
    while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + term() : v - term();
    return v;
  };
  const term = (): number => {
    let v = unary();
    for (;;) {
      if (s[i] === "*") {
        i++;
        v *= unary();
      } else if (s[i] === "/") {
        i++;
        const d = unary();
        if (d === 0) throw new CalcError("DIVIDE_BY_ZERO");
        v /= d;
      } else return v;
    }
  };
  const unary = (): number => {
    if (s[i] === "-") {
      i++;
      return -unary();
    }
    if (s[i] === "+") {
      i++;
      return unary();
    }
    return power();
  };
  const power = (): number => {
    const v = postfix();
    if (s[i] !== "^") return v;
    i++;
    const p = Math.pow(v, unary());
    if (!Number.isFinite(p)) throw new CalcError("DOMAIN");
    return p;
  };
  const postfix = (): number => {
    let v = primary();
    while (s[i] === "%") {
      i++;
      v /= 100;
    }
    return v;
  };
  const primary = (): number => {
    if (s[i] === "√") {
      i++;
      const v = primary();
      if (v < 0) throw new CalcError("DOMAIN");
      return Math.sqrt(v);
    }
    if (s[i] === "(") {
      i++;
      const v = expr();
      if (s[i++] !== ")") throw new CalcError("SYNTAX");
      return v;
    }
    const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/i.exec(s.slice(i));
    if (!m) throw new CalcError("SYNTAX");
    i += m[0].length;
    return Number(m[0]);
  };
  try {
    const v = expr();
    if (i !== s.length) return { ok: false, error: "SYNTAX" };
    if (!Number.isFinite(v)) return { ok: false, error: "DOMAIN" };
    return { ok: true, value: Number(v.toPrecision(14)) };
  } catch (e) {
    return { ok: false, error: e instanceof CalcError ? e.code : "SYNTAX" };
  }
}

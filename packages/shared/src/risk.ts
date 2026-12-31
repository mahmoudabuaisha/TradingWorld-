import type { Instrument } from "./instruments.js";
import { round } from "./calculators.js";

/**
 * The one risk engine. The risk calculator, the position calculator, the order ticket of the demo accounts, scenarios
 * and the journal all call `sizePosition`: the same inputs give the same size everywhere.
 *
 * Rules: the size is always rounded DOWN to the broker's lot step; costs and slippage are part of the loss at the stop;
 * the value of a price move is never assumed: it comes from the contract size and the quote currency, and a currency
 * pair without a known rate is an error, not a guess. The result is a plan, not a guarantee: a gap can pass the stop.
 */
export type TradeSide = "long" | "short";

export interface TradingSpec {
  contractSize: number;
  pipSize: number;
  minLot: number;
  lotStep: number;
  maxLot: number;
  base: string;
  quote: string;
  pricePrecision: number;
}

/** Typical retail contract terms; every calculator lets the user type their own broker's. */
export function tradingSpec(i: Instrument): TradingSpec {
  const fine = i.assetClass === "crypto";
  return {
    contractSize: i.contractSize,
    pipSize: i.pipSize,
    minLot: fine ? 0.001 : i.assetClass === "index" ? 0.1 : 0.01,
    lotStep: fine ? 0.001 : i.assetClass === "index" ? 0.1 : 0.01,
    maxLot: 100,
    base: i.base,
    quote: i.quote,
    pricePrecision: i.pricePrecision,
  };
}

/** Units of `account` currency per unit of `quote` currency. Undefined = the rate is not known from these inputs. */
export function quoteToAccount(
  spec: Pick<TradingSpec, "base" | "quote">,
  account: string,
  price: number,
  rate?: number,
): number | undefined {
  if (spec.quote === account) return 1;
  if (rate !== undefined && rate > 0) return rate;
  // USDJPY on a USD account: one yen is 1/price dollars
  if (spec.base === account && price > 0) return 1 / price;
  return undefined;
}

export interface TargetInput {
  price: number;
  /** share of the position closed there, 0..1 */
  share: number;
}
export interface SizeInput {
  spec: TradingSpec;
  accountCurrency: string;
  balance: number;
  /** percent of the balance, or a fixed amount */
  risk: { percent: number } | { amount: number };
  side: TradeSide;
  entry: number;
  stop: number;
  targets?: TargetInput[];
  costs?: {
    /** price units */
    spread?: number;
    slippage?: number;
    /** account currency, per lot, both ways */
    commissionPerLot?: number;
  };
  /** 30 = 1:30; omitted = no margin estimate */
  leverage?: number;
  /** quote → account rate, when neither currency of the pair is the account's */
  rate?: number;
  /** the user's own ceilings */
  limits?: { maxPercent?: number; maxDailyAmount?: number; usedToday?: number };
}

export type RiskIssue =
  "INVALID_NUMBER" | "STOP_EQUALS_ENTRY" | "STOP_WRONG_SIDE" | "TARGET_WRONG_SIDE" | "TARGET_SHARES" | "RATE_NEEDED" | "BELOW_MIN_LOT";
export type RiskWarning =
  "ABOVE_MAX_PERCENT" | "ABOVE_DAILY_LIMIT" | "MARGIN_ABOVE_BALANCE" | "CAPPED_AT_MAX_LOT" | "RR_BELOW_ONE" | "COSTS_HEAVY";

export interface TargetResult {
  price: number;
  share: number;
  lots: number;
  /** net of its share of the costs */
  profit: number;
  r: number;
}
export interface SizeResult {
  ok: boolean;
  issues: RiskIssue[];
  warnings: RiskWarning[];
  /** what the user agreed to lose */
  riskAmount: number;
  riskPercent: number;
  /** lots, rounded down to the step */
  lots: number;
  units: number;
  /** before rounding: shown so the rounding is visible */
  exactLots: number;
  stopDistance: number;
  stopPips: number;
  /** account currency per pip for the whole position */
  pipValue: number;
  /** loss at the stop with costs, for the rounded size */
  lossAtStop: number;
  costs: number;
  targets: TargetResult[];
  /** weighted over the targets' shares */
  averageExit?: number;
  profitAtTargets?: number;
  rr?: number;
  margin?: number;
  notional?: number;
}

const EPS = 1e-9;
export function floorToStep(value: number, step: number): number {
  if (!(step > 0) || !Number.isFinite(value) || value <= 0) return 0;
  const n = Math.floor(value / step + EPS);
  return Number((n * step).toFixed(8));
}

export function sizePosition(i: SizeInput): SizeResult {
  const issues: RiskIssue[] = [];
  const warnings: RiskWarning[] = [];
  const targets = i.targets ?? [];
  const wanted = "percent" in i.risk ? (i.balance * i.risk.percent) / 100 : i.risk.amount;
  const base: SizeResult = {
    ok: false,
    issues,
    warnings,
    riskAmount: Number.isFinite(wanted) ? round(wanted, 2) : 0,
    riskPercent: i.balance > 0 && Number.isFinite(wanted) ? round((wanted / i.balance) * 100, 3) : 0,
    lots: 0,
    units: 0,
    exactLots: 0,
    stopDistance: 0,
    stopPips: 0,
    pipValue: 0,
    lossAtStop: 0,
    costs: 0,
    targets: [],
  };
  const numbers = [i.balance, wanted, i.entry, i.stop, i.spec.contractSize, i.spec.pipSize, ...targets.flatMap((t) => [t.price, t.share])];
  if (numbers.some((n) => !Number.isFinite(n) || n <= 0)) {
    issues.push("INVALID_NUMBER");
    return base;
  }
  const dir = i.side === "long" ? 1 : -1;
  const distance = (i.entry - i.stop) * dir;
  if (Math.abs(i.entry - i.stop) < EPS) issues.push("STOP_EQUALS_ENTRY");
  else if (distance < 0) issues.push("STOP_WRONG_SIDE");
  if (targets.some((t) => (t.price - i.entry) * dir <= 0)) issues.push("TARGET_WRONG_SIDE");
  const shares = targets.reduce((s, t) => s + t.share, 0);
  if (targets.length && shares > 1 + 1e-6) issues.push("TARGET_SHARES");
  const conv = quoteToAccount(i.spec, i.accountCurrency, i.entry, i.rate);
  if (conv === undefined) issues.push("RATE_NEEDED");
  if (issues.length || conv === undefined) return base;

  const perPrice = i.spec.contractSize * conv; // account currency per 1.0 of price, per lot
  const slip = (i.costs?.spread ?? 0) + (i.costs?.slippage ?? 0);
  const commission = i.costs?.commissionPerLot ?? 0;
  const lossPerLot = (distance + slip) * perPrice + commission;
  const exact = wanted / lossPerLot;
  let lots = floorToStep(exact, i.spec.lotStep);
  if (lots > i.spec.maxLot) {
    lots = i.spec.maxLot;
    warnings.push("CAPPED_AT_MAX_LOT");
  }
  const r: SizeResult = {
    ...base,
    exactLots: round(exact, 6),
    stopDistance: round(distance, 8),
    stopPips: round(distance / i.spec.pipSize, 2),
  };
  if (lots < i.spec.minLot - EPS) {
    issues.push("BELOW_MIN_LOT");
    return r;
  }
  const costs = lots * (slip * perPrice + commission);
  r.ok = true;
  r.lots = lots;
  r.units = round(lots * i.spec.contractSize, 6);
  r.pipValue = round(lots * i.spec.pipSize * perPrice, 4);
  r.lossAtStop = round(lots * lossPerLot, 2);
  r.costs = round(costs, 2);
  r.targets = targets.map((t) => {
    const part = lots * t.share;
    const gross = part * (t.price - i.entry) * dir * perPrice;
    const net = gross - costs * t.share;
    return {
      price: t.price,
      share: t.share,
      lots: round(part, 4),
      profit: round(net, 2),
      r: round(((t.price - i.entry) * dir) / distance, 2),
    };
  });
  if (targets.length && shares > 0) {
    r.averageExit = round(targets.reduce((s, t) => s + t.price * t.share, 0) / shares, i.spec.pricePrecision + 1);
    r.profitAtTargets = round(
      r.targets.reduce((s, t) => s + t.profit, 0),
      2,
    );
    // reward for the shares planned against the full risk
    r.rr = round(r.targets.reduce((s, t) => s + t.r * t.share, 0) / shares, 2);
    if (r.rr < 1) warnings.push("RR_BELOW_ONE");
  }
  if (i.leverage && i.leverage > 0) {
    r.notional = round(lots * perPrice * i.entry, 2);
    r.margin = round(r.notional / i.leverage, 2);
    if (r.margin > i.balance) warnings.push("MARGIN_ABOVE_BALANCE");
  }
  if (i.limits?.maxPercent !== undefined && r.riskPercent > i.limits.maxPercent + EPS) warnings.push("ABOVE_MAX_PERCENT");
  if (i.limits?.maxDailyAmount !== undefined && (i.limits.usedToday ?? 0) + r.lossAtStop > i.limits.maxDailyAmount + EPS)
    warnings.push("ABOVE_DAILY_LIMIT");
  if (r.costs > r.lossAtStop * 0.25) warnings.push("COSTS_HEAVY");
  return r;
}

export const RISK_MESSAGES: Record<RiskIssue | RiskWarning, { ar: string; en: string }> = {
  INVALID_NUMBER: { ar: "أكمل الأرقام: كل القيم يجب أن تكون أكبر من صفر.", en: "Fill in the numbers: every value must be above zero." },
  STOP_EQUALS_ENTRY: { ar: "وقف الخسارة يساوي سعر الدخول.", en: "The stop is equal to the entry." },
  STOP_WRONG_SIDE: { ar: "وقف الخسارة في الجهة الخاطئة من الدخول.", en: "The stop is on the wrong side of the entry." },
  TARGET_WRONG_SIDE: { ar: "هدف في الجهة الخاطئة من الدخول.", en: "A target is on the wrong side of the entry." },
  TARGET_SHARES: { ar: "مجموع نسب الأهداف أكبر من 100%.", en: "The targets add up to more than 100%." },
  RATE_NEEDED: {
    ar: "أدخل سعر تحويل عملة التسعير إلى عملة حسابك.",
    en: "Enter the rate from the quote currency to your account currency.",
  },
  BELOW_MIN_LOT: {
    ar: "الحجم المحسوب أصغر من أقل حجم مسموح: المخاطرة لا تكفي لهذا الوقف.",
    en: "The size is below the smallest allowed: the risk is too small for this stop.",
  },
  ABOVE_MAX_PERCENT: { ar: "المخاطرة أعلى من حدك لكل صفقة.", en: "The risk is above your limit per trade." },
  ABOVE_DAILY_LIMIT: { ar: "هذه الصفقة تتجاوز حد خسارتك اليومي.", en: "This trade goes past your daily loss limit." },
  MARGIN_ABOVE_BALANCE: { ar: "الهامش المطلوب أكبر من الرصيد.", en: "The margin needed is larger than the balance." },
  CAPPED_AT_MAX_LOT: { ar: "الحجم حُدّ بأقصى حجم للأداة.", en: "The size was capped at the instrument's maximum." },
  RR_BELOW_ONE: { ar: "العائد المتوقع أقل من المخاطرة.", en: "The planned reward is smaller than the risk." },
  COSTS_HEAVY: { ar: "التكاليف أكثر من ربع الخسارة عند الوقف.", en: "Costs are over a quarter of the loss at the stop." },
};

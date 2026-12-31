/** Charts on one screen talk through this: the time range on view and the crosshair, by time, so timeframes may differ. */
export interface LinkMessage {
  range?: { from: number; to: number };
  cross?: number | null;
}
export class ChartLink {
  private readonly subs = new Map<object, (m: LinkMessage) => void>();
  join(who: object, on: (m: LinkMessage) => void) {
    this.subs.set(who, on);
    return () => void this.subs.delete(who);
  }
  send(who: object, m: LinkMessage) {
    for (const [k, on] of this.subs) if (k !== who) on(m);
  }
}

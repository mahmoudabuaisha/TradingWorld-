import { dateKey, isTimeZone, nextOccurrence, occurrenceAt, occursOn, type Recurrence } from "@tradingworld/shared";
import type { Doc, Repositories } from "../repositories/memory.js";
import type { NotificationService } from "./notifications.js";
import { traced } from "../ops/telemetry.js";
import { describeError } from "../providers/support/status.js";

/**
 * One reminder service for alarms, routine tasks, calendar events and meetings, delivered through the one notification
 * service. Each occurrence has a key that can be created once, so a restart or two servers never ring twice. The result
 * of every channel is on the notification itself: a refused push permission reads as skipped, not as delivered.
 */
export class ReminderService {
  private timer?: NodeJS.Timeout;
  private busy = false;
  readonly stats = { runs: 0, sent: 0, errors: 0, lastAt: 0 };
  constructor(
    private repos: Repositories,
    private notifications: NotificationService,
    private opts: { seconds?: number; now?: () => number; log?: (m: string) => void } = {},
  ) {}

  private async once(key: string, userId: string, scopeId: string, at: number, send: () => Promise<{ id: string }>): Promise<boolean> {
    let mark: Doc;
    try {
      mark = await this.repos.docs.create({ collection: "reminderLog", ownerId: userId, scopeId, key, data: { at } });
    } catch {
      return false; // already sent
    }
    const n = await send();
    await this.repos.docs.update(mark.id, { data: { at, sentAt: Date.now(), notification: n.id } });
    this.stats.sent++;
    return true;
  }

  /** Everything due in (now − 10 min, now]. Older ones were missed while the server was down and are not sent late. */
  async run(): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    const now = (this.opts.now ?? Date.now)();
    const from = now - 10 * 60_000;
    let sent = 0;
    const attempt = async (f: () => Promise<boolean>) => {
      try {
        if (await f()) sent++;
      } catch (e) {
        this.stats.errors++;
        this.opts.log?.(describeError(e));
      }
    };
    try {
      for (const a of await this.repos.docs.list({ collection: "rec:alarm", limit: 50_000 })) {
        const d = a.data as unknown as Recurrence & { title: string; reason?: string; enabled: boolean; snoozedUntil?: number };
        if (!d.enabled || !a.ownerId || !isTimeZone(d.tz)) continue;
        const due = d.snoozedUntil && d.snoozedUntil > from ? d.snoozedUntil : nextOccurrence(d, from);
        if (due === undefined || due > now || due <= from) continue;
        await attempt(() =>
          this.once(`alarm:${a.id}:${due}`, a.ownerId!, a.id, due, () =>
            this.notifications.notify(a.ownerId!, {
              kind: "reminder",
              title: { ar: "تذكير", en: "Reminder" },
              body: { ar: d.reason ? `${d.title}: ${d.reason}` : d.title, en: d.reason ? `${d.title}: ${d.reason}` : d.title },
              url: "/tools/alarms",
            }),
          ),
        );
      }
      for (const t of await this.repos.docs.list({ collection: "rec:task", limit: 50_000 })) {
        const d = t.data as unknown as Recurrence & { title: string; remind?: number; archived: boolean };
        if (d.remind === undefined || d.archived || !t.ownerId || !isTimeZone(d.tz)) continue;
        const lead = d.remind * 60_000;
        const date = dateKey(now + lead, d.tz);
        if (!occursOn(d, date)) continue;
        const due = occurrenceAt(d, date) - lead;
        if (due > now || due <= from) continue;
        await attempt(() =>
          this.once(`task:${t.id}:${date}`, t.ownerId!, t.id, due, () =>
            this.notifications.notify(t.ownerId!, {
              kind: "reminder",
              title: { ar: "مهمة في روتينك", en: "A task in your routine" },
              body: { ar: `${d.title} · ${d.time}`, en: `${d.title} · ${d.time}` },
              url: "/routine",
            }),
          ),
        );
      }
      const events = new Map((await this.repos.docs.list({ collection: "event", limit: 10_000 })).map((e) => [e.id, e]));
      for (const r of await this.repos.docs.list({ collection: "eventReminder", limit: 50_000 })) {
        const e = r.scopeId && events.get(r.scopeId);
        if (!e || !r.ownerId) continue;
        const due = Number(e.data.at) - Number(r.data.minutes) * 60_000;
        if (due > now || due <= from) continue;
        const title = e.data.title as { ar: string; en: string };
        await attempt(() =>
          this.once(`event:${r.id}:${due}`, r.ownerId!, e.id, due, () =>
            this.notifications.notify(r.ownerId!, {
              kind: "reminder",
              title: { ar: `حدث اقتصادي بعد ${String(r.data.minutes)} دقيقة`, en: `Economic event in ${String(r.data.minutes)} minutes` },
              body: { ar: title.ar || title.en, en: title.en || title.ar },
              url: `/calendar?id=${e.id}`,
            }),
          ),
        );
      }
    } finally {
      this.busy = false;
      this.stats.runs++;
      this.stats.lastAt = Date.now();
    }
    return sent;
  }
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void traced("job reminders", () => this.run()), (this.opts.seconds ?? 20) * 1000);
    this.timer.unref?.();
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}

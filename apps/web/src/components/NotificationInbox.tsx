"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { AppNotification } from "@tradingworld/shared";
import { api } from "@/lib/api";
import { useApp } from "@/store/useApp";
import { Badge, Card, Empty, useDates, useL } from "./ui/kit";

/** Fired after the inbox changes so the sheet-bar bell refreshes without waiting for its poll. */
export const INBOX_EVENT = "tw:inbox";

/** Unread count for the bell: polled every 30 s and on INBOX_EVENT. */
export function useUnread(token?: string): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!token) {
      setN(0);
      return;
    }
    let live = true;
    const tick = () =>
      api
        .notifications(token, 1)
        .then((r) => {
          if (live) setN(r.unread);
        })
        .catch(() => undefined);
    void tick();
    const onEvent = () => void tick();
    const id = setInterval(onEvent, 30_000);
    window.addEventListener(INBOX_EVENT, onEvent);
    return () => {
      live = false;
      clearInterval(id);
      window.removeEventListener(INBOX_EVENT, onEvent);
    };
  }, [token]);
  return n;
}

const CHANNEL: Record<string, [string, string]> = {
  telegram: ["تيليغرام", "Telegram"],
  email: ["البريد", "Email"],
  push: ["إشعار المتصفح", "Browser push"],
  webhook: ["Webhook", "Webhook"],
};
/** Every message sent to the user, with what happened on each channel. */
export function NotificationInbox({ refreshKey = 0 }: { refreshKey?: number }) {
  const token = useApp((s) => s.token);
  const { L, T } = useL();
  const d = useDates();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<unknown>();
  const load = useCallback(async () => {
    if (!token) return;
    const r = await api.notifications(token, 50);
    setError(undefined);
    setItems(r.notifications);
    setUnread(r.unread);
  }, [token]);
  useEffect(() => {
    void load().catch(setError);
  }, [load, refreshKey]);
  if (!token) return null;
  const markAll = async () => {
    await api.markNotificationsRead(token);
    await load();
    window.dispatchEvent(new Event(INBOX_EVENT));
  };
  return (
    <Card
      id="inbox"
      pad={false}
      title={
        <>
          {L("صندوق الإشعارات", "Inbox")} {unread > 0 && <Badge tone="gold">{unread}</Badge>}
        </>
      }
      actions={
        <button id="inbox-read" className="btn-ghost" disabled={!unread} onClick={() => void markAll()}>
          {L("تعليم الكل كمقروء", "Mark all read")}
        </button>
      }
    >
      {items.length ? (
        <ul className="divide-y divide-hair">
          {items.map((n) => (
            <li key={n.id} className={`px-4 py-3 ${n.readAt ? "" : "border-s-2 border-s-ink"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className={`text-sm ${n.readAt ? "" : "font-semibold"}`}>
                  {n.url ? (
                    <Link href={n.url} className="hover:underline">
                      {T(n.title)}
                    </Link>
                  ) : (
                    T(n.title)
                  )}
                </span>
                <span className="text-xs text-ink-3">{d.full(n.createdAt)}</span>
              </div>
              <p className="text-sm text-ink-2">{T(n.body)}</p>
              {n.deliveries.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {n.deliveries.map((x) => (
                    <span
                      key={x.channel}
                      title={x.detail}
                      className={`chip ${x.status === "sent" ? "text-up-ink" : x.status === "failed" ? "text-down-ink" : "text-ink-3"}`}
                    >
                      {L(...(CHANNEL[x.channel] ?? [x.channel, x.channel]))}:{" "}
                      {x.status === "sent" ? L("وصل", "sent") : x.status === "failed" ? L("فشل", "failed") : L("لم يُرسل", "skipped")}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          q={{ error, reload: () => load().catch(setError) }}
          title={L("لا إشعارات بعد", "No notifications yet")}
          text={L("يظهر هنا كل تنبيه أو تذكير عند انطلاقه.", "Alerts and reminders show up here when they fire.")}
        />
      )}
    </Card>
  );
}

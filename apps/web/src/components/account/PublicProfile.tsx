"use client";
import Link from "next/link";
import { useState } from "react";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { Icon } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { Avatar, FileImage } from "../ui/files";
import { Badge, Card, confirm, Empty, Failed, Loading, Note, useAction, useDates, useL } from "../ui/kit";
import { ReportDialog } from "../community/posts";
import { LEVEL } from "../learn/library";
import { SESSION_WORDS } from "../journal/trades";
import { EarthCover } from "./EarthCover";

interface Pub {
  profile: {
    username: string;
    displayName: string;
    member?: string;
    verified?: boolean;
    followers: number;
    following: number;
    avatar?: string;
    cover?: string;
    bio?: string;
    country?: string;
    links?: { label: string; url: string }[];
    joined?: number;
    level?: keyof typeof LEVEL;
    identity?: { assets?: string[]; schools?: string[]; sessions?: string[]; timeframes?: string[]; style?: string };
    learning?: { completed: number };
    achievements?: { id: string; title: { ar: string; en: string }; at?: number }[];
    watchlist?: string[];
    posts?: { id: string; title: string; body: string; createdAt: number }[];
    shows: string[];
  };
  relation: { following: "accepted" | "pending" | null; blocked: boolean } | null;
}
export function PublicProfile({ name }: { name: string }) {
  const { L, T } = useL();
  const d = useDates();
  const { user } = useApp();
  const q = useApi<Pub>(`/u/${encodeURIComponent(name)}`);
  const { busy, run } = useAction();
  const [report, setReport] = useState(false);
  if (q.error) return <Failed error={q.error} />;
  if (!q.data) return <Loading rows={3} />;
  const { profile: p, relation: r } = q.data;
  const mine = user?.username === p.username;
  const act = (m: "POST" | "DELETE", w: "follow" | "block", done?: string) =>
    void run(() => call(m, `/u/${p.username}/${w}`), done).then(() => q.reload());
  const id = p.identity;
  const chips = [
    ...(id?.schools ?? []),
    ...(id?.sessions?.map((s) => L(...(SESSION_WORDS[s] ?? ([s, s] as [string, string])))) ?? []),
    ...(id?.timeframes ?? []),
  ];
  return (
    <div className="space-y-4">
      {mine && (
        <Note tone="gold">
          {L("هكذا يرى الآخرون ملفك. ما لا يظهر هنا يبقى خاصًا.", "This is how others see you. What isn't here stays private.")}{" "}
          <Link className="underline" href="/profile?tab=security">
            {L("تحكّم بما يظهر", "Choose what shows")}
          </Link>
        </Note>
      )}
      <section className="card relative overflow-hidden border-accent-line">
        <div className="absolute inset-0">
          {p.cover ? <FileImage id={p.cover} alt="" className="h-full w-full object-cover opacity-60" /> : <EarthCover />}
        </div>
        <div className="absolute inset-0 bg-panel/50" />
        <div className="relative flex flex-wrap items-center gap-5 p-6">
          <span className="rounded-full ring-2 ring-accent">
            <Avatar name={p.displayName} file={p.avatar} size={96} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold">
              {p.displayName}
              {p.verified && <Icon name="check" size={18} className="text-accent" />}
            </h1>
            <p className="text-ink-2" dir="ltr">
              @{p.username}
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
              {p.level && (
                <Badge tone="gold">
                  {L("المستوى", "Level")}: {L(...LEVEL[p.level])}
                </Badge>
              )}
              <span>
                <b className="num">{p.followers}</b> {L("متابع", "followers")}
              </span>
              <span>
                <b className="num">{p.following}</b> {L("يتابع", "following")}
              </span>
              {p.country && <span>{p.country}</span>}
              {p.joined && (
                <span>
                  {L("انضم", "Joined")} {d.date(p.joined)}
                </span>
              )}
            </p>
          </div>
          {user && !mine && (
            <div className="flex flex-wrap gap-2">
              {!r?.blocked && (
                <button
                  className={r?.following ? "btn-line" : "btn"}
                  disabled={busy}
                  onClick={() => act(r?.following ? "DELETE" : "POST", "follow")}
                >
                  {r?.following === "pending"
                    ? L("طلب مرسل", "Requested")
                    : r?.following
                      ? L("إلغاء المتابعة", "Unfollow")
                      : L("متابعة", "Follow")}
                </button>
              )}
              <button
                className="btn-ghost"
                disabled={busy}
                onClick={() =>
                  r?.blocked
                    ? act("DELETE", "block")
                    : void confirm({
                        title: L("حظر هذا العضو؟", "Block this member?"),
                        text: L("لن يرى أحدكما محتوى الآخر.", "Neither of you will see the other's content."),
                        yes: L("حظر", "Block"),
                        danger: true,
                      }).then((ok) => ok && act("POST", "block"))
                }
              >
                {r?.blocked ? L("إلغاء الحظر", "Unblock") : L("حظر", "Block")}
              </button>
              <button className="btn-ghost" onClick={() => setReport(true)}>
                <Icon name="flag" size={15} />
                {L("إبلاغ", "Report")}
              </button>
            </div>
          )}
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {(p.bio || p.links?.length) && (
          <Card title={L("نبذة", "About")} icon="user">
            {p.bio && <p className="whitespace-pre-line text-sm leading-7">{p.bio}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {p.links?.map((x) => (
                <a key={x.url} className="chip hover:border-accent" href={x.url} target="_blank" rel="noopener noreferrer nofollow">
                  <Icon name="link" size={12} />
                  {x.label}
                </a>
              ))}
            </div>
          </Card>
        )}
        {id && (
          <Card title={L("الهوية التداولية", "Trading identity")} icon="card">
            <div className="flex flex-wrap gap-1.5">
              {id.assets?.map((s) => (
                <span key={s} className="chip">
                  <AssetIcon symbol={s} size={14} />
                  {s}
                </span>
              ))}
              {chips.map((c) => (
                <span key={c} className="chip">
                  {c}
                </span>
              ))}
            </div>
          </Card>
        )}
        {p.watchlist && (
          <Card title={L("قائمة المتابعة", "Watchlist")} icon="eye">
            <div className="flex flex-wrap gap-1.5">
              {p.watchlist.map((s) => (
                <Link key={s} className="chip hover:border-accent" href={`/chart?symbol=${s}`}>
                  <AssetIcon symbol={s} size={14} />
                  {s}
                </Link>
              ))}
            </div>
          </Card>
        )}
        {(p.achievements || p.learning) && (
          <Card title={L("التعلم والإنجازات", "Learning and achievements")} icon="trophy">
            {p.learning && (
              <p className="mb-2 text-sm">
                {L("دروس مكتملة", "Lessons done")}: <b className="num">{p.learning.completed}</b>
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {p.achievements?.map((a) => (
                <span key={a.id} className="chip">
                  <Icon name="trophy" size={12} />
                  {T(a.title)}
                </span>
              ))}
            </div>
          </Card>
        )}
      </div>
      {!!p.posts?.length && (
        <Card title={L("المنشورات", "Posts")} icon="chat">
          <ul className="divide-y divide-hair">
            {p.posts.map((x) => (
              <li key={x.id}>
                <Link className="flex justify-between gap-3 py-2.5 hover:text-accent-ink" href={`/community?post=${x.id}`}>
                  <span className="truncate">{x.title || x.body.slice(0, 90)}</span>
                  <span className="text-xs text-ink-3">{d.date(x.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!p.shows.length && (
        <Card>
          <Empty
            icon="lock"
            title={L("ملف خاص", "Private profile")}
            text={L("لم يختر صاحب الملف إظهار تفاصيل.", "This member hasn't chosen to show details.")}
          />
        </Card>
      )}
      {report && <ReportDialog target="user" id={p.username} onClose={() => setReport(false)} />}
    </div>
  );
}

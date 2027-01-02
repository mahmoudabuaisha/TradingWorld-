"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BREACH_WORDS,
  can,
  isStaff,
  PROFILE_FIELDS,
  riskBreaches,
  ROLE_LABELS,
  SPACE_ROLE_LABELS,
  VISIBILITIES,
  type Performance,
  type ProfileField,
  type RecordKind,
  type Role,
  type SpaceRole,
  type Visibility,
} from "@tradingworld/shared";
import { call } from "@/lib/client";
import { useApi } from "@/hooks/useApi";
import { useParam } from "@/hooks/useParam";
import { useRecords } from "@/hooks/useRecords";
import { useApp, zoneOf } from "@/store/useApp";
import { Icon } from "../Icon";
import { LineChart } from "../ui/charts";
import { Avatar, FileImage, UploadButton, useMyAvatar } from "../ui/files";
import {
  Badge,
  Bar,
  Card,
  DemoMark,
  Dialog,
  Empty,
  Failed,
  Field,
  fmt,
  ListInput,
  Loading,
  money,
  Note,
  Private,
  Rows,
  signClass,
  signed,
  Stat,
  Stats,
  Tabs,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { RecordDialog, type FieldDef, type Words } from "../ui/form";
import { DemoView } from "../journal/DemoView";
import { PerformancePanel } from "../journal/PerformanceView";
import { SESSION_WORDS, type DemoAcc, type Trade } from "../journal/trades";
import { LEVEL } from "../learn/library";
import { CoachPanel } from "../learn/pages";
import { RiskRulesDialog, useRiskRules } from "../tools/RiskCalculator";
import { ZoneSelect } from "../tools/Calculators";
import { Facts } from "../work/parts";
import { PlacementCard } from "./Placement";
import { ProgressPanel, type ProgressData } from "./ProgressView";
import { SecurityPanel } from "./Security";
import { PlanPanel } from "./PlansView";
import { AppearancePanel } from "./SettingsView";

interface Mine {
  user: {
    id: string;
    displayName: string;
    username?: string;
    member?: string;
    role: Role;
    status?: string;
    createdAt: number;
    email: string;
    plan?: string;
  };
  profile: {
    bio?: string;
    country?: string;
    tz?: string;
    links?: { label: string; url: string }[];
    avatar?: string;
    cover?: string;
    visibility: Record<ProfileField, Visibility>;
    contact?: string;
    follow?: string;
    verified?: boolean;
  };
  plan: { name: { ar: string; en: string } };
}
const FIELD: Record<ProfileField, Words> = {
  avatar: ["الصورة الشخصية", "Picture"],
  cover: ["الغلاف", "Cover"],
  bio: ["النبذة", "Bio"],
  country: ["الدولة", "Country"],
  links: ["الروابط", "Links"],
  joined: ["تاريخ الانضمام", "Join date"],
  level: ["المستوى", "Level"],
  identity: ["الهوية التداولية", "Trading identity"],
  learning: ["التقدم التعليمي", "Learning progress"],
  achievements: ["الإنجازات", "Achievements"],
  posts: ["المنشورات", "Posts"],
  watchlist: ["قائمة المتابعة", "Watchlist"],
};
const VIS: Record<Visibility, Words> = { private: ["خاص بي", "Only me"], team: ["أعضاء فرقي", "My teams"], public: ["عام", "Public"] };
export const STATUS_WORDS: Record<string, Words> = {
  active: ["نشط", "Active"],
  muted: ["مكتوم في المجتمع", "Muted in the community"],
  suspended: ["موقوف", "Suspended"],
  deleting: ["قيد الحذف", "Being deleted"],
};
const STYLE: Record<string, Words> = {
  scalping: ["سكالبينج", "Scalping"],
  day: ["يومي", "Day trading"],
  swing: ["سوينغ", "Swing"],
  position: ["طويل المدى", "Position"],
  "": ["—", "—"],
};

function EditProfile({ m, onClose, onSaved }: { m: Mine; onClose: () => void; onSaved: () => void }) {
  const { L } = useL();
  const app = useApp();
  const p = m.profile;
  const [f, setF] = useState({
    displayName: m.user.displayName,
    username: m.user.username ?? "",
    bio: p.bio ?? "",
    country: p.country ?? "",
    tz: p.tz ?? zoneOf(app),
    links: p.links ?? [],
    avatar: p.avatar ?? null,
    cover: p.cover ?? null,
  });
  const [link, setLink] = useState({ label: "", url: "https://" });
  const { busy, run } = useAction();
  const save = () =>
    void run(
      async () => {
        if (f.username !== m.user.username) await call("PUT", "/profile/username", { username: f.username });
        const { username: _u, ...rest } = f;
        await call("PATCH", "/profile", rest);
        if (app.user) app.setAuth(app.token, { ...app.user, displayName: f.displayName, username: f.username }, app.remember);
        useMyAvatar.setState({ token: app.token, id: f.avatar ?? undefined });
        return true;
      },
      L("حُفظ ملفك", "Profile saved"),
    ).then((r) => r && (onSaved(), onClose()));
  return (
    <Dialog
      wide
      title={L("تعديل الملف", "Edit profile")}
      onClose={onClose}
      footer={
        <button className="btn" disabled={busy || f.displayName.trim().length < 2} onClick={save}>
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
        <div className="flex items-center gap-3">
          {f.avatar ? (
            <FileImage id={f.avatar} alt="" className="h-16 w-16 rounded-full object-cover" />
          ) : (
            <Avatar name={f.displayName} size={64} />
          )}
          <div className="flex flex-col gap-1">
            <UploadButton accept="image/png,image/jpeg,image/webp" max={512} onDone={(x) => setF({ ...f, avatar: x.id })}>
              {L("الصورة الشخصية", "Picture")}
            </UploadButton>
            {f.avatar && (
              <button className="btn-ghost" onClick={() => setF({ ...f, avatar: null })}>
                {L("إزالة", "Remove")}
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {f.cover ? (
            <FileImage id={f.cover} alt="" className="h-16 w-28 rounded object-cover" />
          ) : (
            <span className="grid h-16 w-28 place-items-center rounded border border-hair text-xs text-ink-2">
              {L("بلا غلاف", "No cover")}
            </span>
          )}
          <div className="flex flex-col gap-1">
            <UploadButton accept="image/png,image/jpeg,image/webp" onDone={(x) => setF({ ...f, cover: x.id })}>
              {L("صورة الغلاف", "Cover")}
            </UploadButton>
            {f.cover && (
              <button className="btn-ghost" onClick={() => setF({ ...f, cover: null })}>
                {L("إزالة الغلاف", "Remove cover")}
              </button>
            )}
          </div>
        </div>
        <Field label={L("الاسم", "Name")}>
          <input className="input" maxLength={60} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        </Field>
        <Field label={L("اسم المستخدم", "Username")} hint={L("فريد، أحرف إنجليزية وأرقام", "Unique: letters and digits")}>
          <input
            className="input"
            dir="ltr"
            maxLength={30}
            value={f.username}
            onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })}
          />
        </Field>
        <Field label={L("نبذة", "Bio")} className="sm:col-span-2">
          <textarea className="input" rows={3} maxLength={600} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
        </Field>
        <Field label={L("الدولة", "Country")}>
          <input className="input" maxLength={60} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
        </Field>
        <Field label={L("المنطقة الزمنية", "Time zone")}>
          <ZoneSelect value={f.tz} onChange={(tz) => setF({ ...f, tz })} />
        </Field>
        <div className="sm:col-span-2">
          <span className="label">{L("روابط التواصل (اختيارية)", "Links (optional)")}</span>
          <ul className="mb-2 space-y-1.5">
            {f.links.map((x, i) => (
              <li key={i} className="flex items-center gap-2 border-b border-hair py-1.5 text-sm">
                <b>{x.label}</b>
                <span className="min-w-0 flex-1 truncate text-ink-3" dir="ltr">
                  {x.url}
                </span>
                <button aria-label={L("إزالة", "Remove")} onClick={() => setF({ ...f, links: f.links.filter((_, k) => k !== i) })}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
          {f.links.length < 6 && (
            <div className="flex gap-2">
              <input
                className="input w-32"
                value={link.label}
                placeholder={L("الاسم", "Label")}
                aria-label={L("اسم الرابط", "Link label")}
                onChange={(e) => setLink({ ...link, label: e.target.value })}
              />
              <input
                className="input flex-1"
                dir="ltr"
                value={link.url}
                aria-label={L("الرابط", "Link")}
                onChange={(e) => setLink({ ...link, url: e.target.value })}
              />
              <button
                className="btn-line"
                disabled={!link.label.trim() || !/^https:\/\/\S+\.\S+/.test(link.url)}
                onClick={() => (setF({ ...f, links: [...f.links, link] }), setLink({ label: "", url: "https://" }))}
              >
                {L("إضافة", "Add")}
              </button>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
export const identityDefs = (T: (b: { ar: string; en: string }) => string): FieldDef[] => [
  { name: "level", label: ["المستوى", "Level"], type: "select", half: true, options: Object.entries(LEVEL).map(([k, w]) => [k, ...w]) },
  { name: "years", label: ["سنوات الخبرة", "Years of experience"], type: "number", half: true },
  {
    name: "style",
    label: ["أسلوب التداول", "Trading style"],
    type: "select",
    half: true,
    options: Object.entries(STYLE).map(([k, w]) => [k, ...w]),
  },
  {
    name: "sessions",
    label: ["الجلسات المفضلة", "Preferred sessions"],
    type: "checks",
    options: ["sydney", "tokyo", "london", "newyork"].map((k) => [k, ...SESSION_WORDS[k]!]),
  },
  { name: "assets", label: ["الأصول المفضلة", "Favourite instruments"], type: "symbols" },
  { name: "timeframes", label: ["الفريمات المفضلة", "Preferred timeframes"], type: "timeframes" },
  { name: "markets", label: ["الأسواق", "Markets"], type: "tags" },
  {
    name: "schools",
    label: ["مدارس التحليل", "Schools of analysis"],
    type: "tags",
    hint: [T({ ar: "مثل: SMC، برايس أكشن، كلاسيكي", en: "" }), "For example: SMC, price action, classical"],
  },
  { name: "learningGoals", label: ["أهداف التعلم والتطور", "Learning goals"], type: "area" },
  { name: "strengths", label: ["نقاط القوة", "Strengths"], type: "list" },
  { name: "weaknesses", label: ["ما أعمل على تحسينه", "What I'm improving"], type: "list" },
];
export function IdentityCard() {
  const { L, T } = useL();
  const q = useRecords("tradingIdentity");
  const [edit, setEdit] = useState(false);
  const r = q.items[0];
  const d = r?.data;
  const words = (v?: (string | undefined)[]) => {
    const t = (v ?? []).filter(Boolean) as string[];
    return t.length ? (
      <bdi className="font-sans">{t.join(L("، ", ", "))}</bdi>
    ) : (
      <span className="font-normal text-ink-2">{L("لم يُحدد", "Not set")}</span>
    );
  };
  return (
    <Card
      title={L("الهوية التداولية", "Trading identity")}
      actions={
        <button className="btn-ghost" onClick={() => setEdit(true)}>
          <Icon name="edit" size={14} />
          {L("تعديل", "Edit")}
        </button>
      }
    >
      <Rows
        rows={[
          [L("الأصول المفضلة", "Instruments"), words(d?.assets)],
          [L("الجلسات المفضلة", "Sessions"), words(d?.sessions.map((s) => L(...SESSION_WORDS[s]!)))],
          [L("مدارس التحليل", "Schools"), words(d?.schools)],
          [L("الفريمات", "Timeframes"), words(d?.timeframes)],
          [
            L("الأسلوب والخبرة", "Style and experience"),
            words([d?.style ? L(...STYLE[d.style]!) : "", d?.years !== undefined ? `${d.years} ${L("سنوات", "years")}` : ""]),
          ],
        ]}
      />
      {d?.learningGoals && <p className="mt-3 whitespace-pre-line border-t border-hair pt-3 text-sm text-ink-2">{d.learningGoals}</p>}
      {edit && (
        <RecordDialog
          kind="tradingIdentity"
          title={L("هويتي التداولية", "My trading identity")}
          defs={identityDefs(T)}
          initial={{}}
          record={r}
          save={q.save}
          onClose={() => setEdit(false)}
          onSaved={() => setEdit(false)}
        />
      )}
    </Card>
  );
}
function PrivacyCard({ m, reload }: { m: Mine; reload: () => void }) {
  const { L } = useL();
  const { run } = useAction();
  const patch = (b: object) => void run(() => call("PATCH", "/profile", b), L("حُفظ", "Saved")).then(reload);
  return (
    <Card title={L("من يرى ماذا؟", "Who sees what?")}>
      <ul className="divide-y divide-hair">
        {PROFILE_FIELDS.map((f) => (
          <li key={f} className="flex items-center justify-between gap-3 py-2">
            <span className="text-sm">{L(...FIELD[f])}</span>
            <select
              className="input !h-9 w-36 text-sm"
              value={m.profile.visibility[f]}
              aria-label={L(...FIELD[f])}
              onChange={(e) => patch({ visibility: { [f]: e.target.value } })}
            >
              {VISIBILITIES.map((v) => (
                <option key={v} value={v}>
                  {L(...VIS[v])}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <Note className="mt-3" tone="gold">
        {L(
          "الرصيد والصفقات والمخاطر والحالة النفسية والرسائل خاصة دائمًا، ولا يوجد خيار لنشرها.",
          "Balance, trades, risk, state of mind and messages are always private; there is no option to publish them.",
        )}
      </Note>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label={L("من يتابعني؟", "Who may follow me?")}>
          <select className="input" value={m.profile.follow ?? "everyone"} onChange={(e) => patch({ follow: e.target.value })}>
            <option value="everyone">{L("الجميع", "Everyone")}</option>
            <option value="approve">{L("بعد موافقتي", "With my approval")}</option>
            <option value="nobody">{L("لا أحد", "Nobody")}</option>
          </select>
        </Field>
        <Field label={L("من يتواصل معي؟", "Who may contact me?")}>
          <select className="input" value={m.profile.contact ?? "following"} onChange={(e) => patch({ contact: e.target.value })}>
            <option value="everyone">{L("الجميع", "Everyone")}</option>
            <option value="following">{L("من أتابعهم", "People I follow")}</option>
            <option value="nobody">{L("لا أحد", "Nobody")}</option>
          </select>
        </Field>
      </div>
    </Card>
  );
}
function Breaches() {
  const { L, T } = useL();
  const d = useDates();
  const app = useApp();
  const { rules } = useRiskRules();
  const q = useApi<{ trades: Trade[] }>("/journal?mode=demo");
  const acc = useApi<{ accounts: DemoAcc[] }>("/demo/accounts");
  if (!q.data || !rules) return null;
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: zoneOf(app) });
  const list = riskBreaches(q.data.trades, rules, (s) => f.format(s * 1000), acc.data?.accounts[0]?.startBalance);
  return (
    <Card title={L("سجل تجاوز الحدود (ديمو)", "Limits crossed (demo)")}>
      {list.length ? (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
          {list.slice(0, 50).map((b, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 border-b border-hair py-2">
              <Link className="hover:underline" href={`/journal?id=${b.tradeId}`}>
                {T(BREACH_WORDS[b.kind])}
              </Link>
              <span className="num text-down-ink">
                {fmt(b.value, b.kind === "trades" || b.kind === "streak" ? 0 : 2)} / {b.limit}
              </span>
              <span className="text-xs text-ink-3">{d.full(b.at * 1000)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-up-ink">{L("لم تتجاوز أي حد وضعته.", "You haven't crossed any limit you set.")}</p>
      )}
    </Card>
  );
}
function RiskCard() {
  const { L } = useL();
  const { rules } = useRiskRules();
  const [edit, setEdit] = useState(false);
  const row = (a: string, e: string, v: string | undefined): [string, ReactNode] => [
    L(a, e),
    v ?? <span className="font-normal text-ink-2">{L("لم يُحدد", "Not set")}</span>,
  ];
  return (
    <Card
      title={L("إدارة المخاطر", "Risk management")}
      actions={
        <button className="btn-ghost" onClick={() => setEdit(true)}>
          {L("تعديل", "Edit")}
        </button>
      }
    >
      <Rows
        rows={[
          row("حد المخاطرة لكل صفقة", "Risk per trade", rules?.perTradePercent ? `${rules.perTradePercent}%` : undefined),
          row("حد المخاطرة اليومي", "Risk per day", rules?.perDayPercent ? `${rules.perDayPercent}%` : undefined),
          row("أقصى خسارة يومية", "Most daily loss", rules?.maxDailyLoss ? String(rules.maxDailyLoss) : undefined),
          row("أقصى عدد صفقات", "Most trades a day", rules?.maxTrades ? String(rules.maxTrades) : undefined),
        ]}
      />
      {!!rules?.stopRules.length && <Facts rows={[[L("أتوقف عندما", "I stop when"), rules.stopRules]]} />}
      <Link className="btn-line mt-3" href="/tools/risk">
        {L("فتح الحاسبة", "Open calculator")}
      </Link>
      {edit && <RiskRulesDialog onClose={() => setEdit(false)} />}
    </Card>
  );
}
/** What others can open and what only the owner sees, side by side: read from the owner's own choices. */
function WhoSees({ m, go }: { m: Mine; go: (t: string) => void }) {
  const { L } = useL();
  const open = PROFILE_FIELDS.filter((f) => m.profile.visibility[f] !== "private");
  const shut = PROFILE_FIELDS.filter((f) => m.profile.visibility[f] === "private");
  const never: Words[] = [
    ["الرصيد", "Balance"],
    ["الصفقات", "Trades"],
    ["المخاطر", "Risk"],
    ["الحالة النفسية", "State of mind"],
    ["الرسائل", "Messages"],
  ];
  const list = (w: [string, string | undefined][]) => (
    <ul className={`mt-2 text-sm leading-8 ${w.length > 7 ? "gap-x-8 lg:columns-2" : ""}`}>
      {w.map(([t, note]) => (
        <li key={t} className="flex break-inside-avoid justify-between gap-3 border-b border-hair">
          {t}
          {note && <span className="text-xs leading-8 text-ink-2">{note}</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="grid gap-y-6 border-t border-hair pt-4 md:grid-cols-2">
      <div className="md:border-e md:border-hair md:pe-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Icon name="eye" size={16} className="text-ink-2" />
            {L("يراه الآخرون", "Others can see")}
          </h2>
          <button className="text-sm underline underline-offset-4" onClick={() => go("security")}>
            {L("تغيير", "Change")}
          </button>
        </div>
        {open.length ? (
          list(open.map((f) => [L(...FIELD[f]), m.profile.visibility[f] === "team" ? L("فرقي فقط", "My teams only") : undefined]))
        ) : (
          <p className="mt-2 text-sm text-ink-2">{L("لا شيء. ملفك خاص بالكامل.", "Nothing. Your profile is fully private.")}</p>
        )}
      </div>
      <div className="md:ps-8">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Icon name="lock" size={16} className="text-ink-2" />
          {L("خاص بك وحدك", "Only you")}
        </h2>
        {list([
          ...never.map((w): [string, string] => [L(...w), L("دائمًا", "Always")]),
          ...shut.map((f): [string, undefined] => [L(...FIELD[f]), undefined]),
        ])}
      </div>
    </section>
  );
}
function Overview({ m, go }: { m: Mine; go: (t: string) => void }) {
  const { L, T } = useL();
  const d = useDates();
  const { user } = useApp();
  const acc = useApi<{ accounts: DemoAcc[] }>("/demo/accounts");
  const perf = useApi<{ performance: Performance }>("/performance?mode=demo");
  const prog = useApi<ProgressData>("/progress");
  const coach = useApi<{ total: number; completed: number; next: { title: { ar: string; en: string } } | null }>("/coach");
  const id = useRecords("tradingIdentity");
  const analyses = useRecords("analysis");
  const main = acc.data?.accounts[0];
  const p = perf.data?.performance;
  const curve = (p?.curve ?? []).map((x) => ({ t: x.t * 1000, value: x.value }));
  const adher = p?.planRate ?? null;
  const got = prog.data?.achievements.filter((a) => a.at).length ?? 0;
  const level = id.items[0]?.data.level;
  return (
    <div className="space-y-10">
      <section>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            {L("الأداء التجريبي", "Demo performance")} <DemoMark />
          </h2>
          <button className="text-sm underline underline-offset-4" onClick={() => go("performance")}>
            {L("التفاصيل", "Details")}
          </button>
        </div>
        <Stats className="mb-4 min-h-[110px] content-start sm:min-h-0">
          <Stat
            label={L("صافي النتائج", "Net result")}
            value={
              <span className={`num ${signClass(p?.net)}`}>
                {p && p.n > 0 && p.curveUnit === "money" ? money(p.net, main?.currency ?? "USD", true) : "—"}
              </span>
            }
          />
          <Stat label={L("مجموع R", "Total R")} value={<span className={`num ${signClass(p?.totalR)}`}>{signed(p?.totalR)}</span>} />
          <Stat
            label={L("الالتزام بالخطة", "Following the plan")}
            value={<span className="num">{adher === null ? "—" : `${Math.round(adher * 100)}%`}</span>}
          />
          <Stat
            label={L("الحساب التجريبي", "Demo account")}
            href="/profile?tab=demo"
            value={<span className="num">{main ? money(main.balance, main.currency) : "—"}</span>}
          />
        </Stats>
        {curve.length > 1 ? (
          <>
            <LineChart
              points={curve}
              height={260}
              zero
              unit={p!.curveUnit === "R" ? "R" : main?.currency}
              label={L("تطور النتائج في الديمو", "Demo result over time")}
            />
            <p className="mt-1 text-xs text-ink-2">
              {L("حساب محاكاة، ولا يمثل أرباحًا مضمونة.", "A simulated account; not a promise of profit.")}
            </p>
          </>
        ) : (
          <div className="min-h-[285px]">
            {perf.loading ? (
              <Loading rows={1} h={260} />
            ) : (
              <Empty
                q={perf}
                title={L("لا نتائج بعد", "No results yet")}
                text={L("يبدأ الرسم بعد إغلاق صفقتين في الديمو.", "The chart starts after two closed demo trades.")}
                action={
                  <button className="btn-line" onClick={() => go("demo")}>
                    {L("إلى الديمو", "To the demo")}
                  </button>
                }
              />
            )}
          </div>
        )}
      </section>
      <WhoSees m={m} go={go} />
      <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
        <IdentityCard />
        <RiskCard />
      </div>
      <div className="grid gap-x-8 gap-y-8 md:grid-cols-3">
        <Card
          title={L("التقدم التعليمي", "Learning")}
          actions={
            <Link className="text-sm underline underline-offset-4" href="/academy">
              {L("متابعة التعلم", "Keep learning")}
            </Link>
          }
        >
          {coach.data?.total ? (
            <>
              <p className="mb-2 flex items-baseline justify-between text-sm">
                <span className="text-ink-2">{L("الدروس المكتملة", "Lessons done")}</span>
                <bdi className="num">
                  {coach.data.completed}/{coach.data.total}
                </bdi>
              </p>
              <Bar value={(coach.data.completed / coach.data.total) * 100} />
              {coach.data.next && (
                <p className="mt-3 text-sm text-ink-2">
                  {L("التالي", "Next")}: {T(coach.data.next.title)}
                </p>
              )}
            </>
          ) : (
            <Empty q={coach} title={L("لا دروس معتمدة بعد.", "No approved lessons yet.")} />
          )}
          <Rows
            className="mt-2 border-t border-hair"
            rows={[
              [
                <button key="level" className="underline underline-offset-4" onClick={() => go("learning")}>
                  {L("المستوى التعليمي", "Learning level")}
                </button>,
                level ? L(...LEVEL[level]) : "—",
              ],
              [
                <Link key="got" className="underline underline-offset-4" href="/progress">
                  {L("الإنجازات", "Achievements")}
                </Link>,
                prog.data ? got : "—",
              ],
            ]}
          />
        </Card>
        <Card
          title={L("التحليلات المحفوظة", "Saved analyses")}
          actions={
            <button className="text-sm underline underline-offset-4" onClick={() => go("analyses")}>
              {L("عرض الكل", "Show all")}
            </button>
          }
        >
          {analyses.items.length ? (
            <ul className="divide-y divide-hair">
              {analyses.items.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <Link href={`/chart?analysis=${a.id}`} className="flex items-baseline justify-between gap-3 py-2 text-sm hover:underline">
                    <span className="min-w-0 truncate">{a.data.title}</span>
                    <span className="flex-none text-xs text-ink-2">{d.date(a.updatedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty q={analyses} title={L("احفظ أول تحليل من مركز التحليل.", "Save your first analysis from the chart.")} />
          )}
        </Card>
        <Card
          title={L("الخصوصية والأمان", "Privacy and security")}
          actions={
            <button className="text-sm underline underline-offset-4" onClick={() => go("security")}>
              {L("إدارة", "Manage")}
            </button>
          }
        >
          <p className={`text-sm ${user?.twoFactor ? "text-up-ink" : "text-warn-ink"}`}>
            {user?.twoFactor
              ? L("حسابك محمي بخطوتين", "Protected by two steps")
              : L("فعّل التحقق بخطوتين", "Turn on two-step verification")}
          </p>
        </Card>
      </div>
    </div>
  );
}
function Saved() {
  const { L, T } = useL();
  const d = useDates();
  const analyses = useRecords("analysis");
  const tests = useRecords("backtest");
  const strategies = useRecords("strategy");
  const reviews = useRecords("review");
  const alerts = useApi<{ alerts: { id: string; symbol: string; active: boolean }[] }>("/alerts");
  const counts = useApi<{ counts: Partial<Record<RecordKind, number>> }>("/records");
  const block = (title: string, href: string, rows: { id: string; text: string; at: number; href: string }[]) => (
    <Card
      key={title}
      title={title}
      actions={
        <Link className="btn-ghost" href={href}>
          {L("فتح", "Open")}
        </Link>
      }
    >
      {rows.length ? (
        <ul className="divide-y divide-hair text-sm">
          {rows.slice(0, 6).map((r) => (
            <li key={r.id}>
              <Link className="flex justify-between gap-3 py-2 hover:underline" href={r.href}>
                <span className="truncate">{r.text}</span>
                <span className="text-xs text-ink-3">{d.date(r.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">{L("لا شيء محفوظ بعد.", "Nothing saved yet.")}</p>
      )}
    </Card>
  );
  const small: [RecordKind | "alerts", Words, string][] = [
    ["setup", ["نماذج الفرص", "Setups"], "/setups"],
    ["scenario", ["السيناريوهات", "Scenarios"], "/scenarios"],
    ["snapshot", ["اللقطات", "Snapshots"], "/snapshots"],
    ["replay", ["جلسات الإعادة", "Replay sessions"], "/lab/replay"],
    ["scan", ["بحوث الفاحص", "Saved scans"], "/scanner"],
    ["alerts", ["التنبيهات", "Alerts"], "/alerts"],
  ];
  return (
    <div className="space-y-8">
      <Stats>
        {small.map(([k, w, href]) => (
          <Stat
            key={k}
            label={L(...w)}
            href={href}
            value={
              <span className="num">
                {k === "alerts" ? (alerts.data?.alerts.length ?? "—") : counts.data ? (counts.data.counts[k] ?? 0) : "—"}
              </span>
            }
          />
        ))}
      </Stats>
      <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
        {block(
          L("التحليلات المحفوظة", "Saved analyses"),
          "/snapshots?tab=analysis",
          analyses.items.map((r) => ({
            id: r.id,
            text: `${r.data.symbol} ${r.data.timeframe} ${r.data.title}`,
            at: r.updatedAt,
            href: `/chart?analysis=${r.id}`,
          })),
        )}
        {block(
          L("استراتيجياتي", "My strategies"),
          "/strategies",
          strategies.items.map((r) => ({ id: r.id, text: r.data.name, at: r.updatedAt, href: `/strategies?id=${r.id}` })),
        )}
        {block(
          L("نتائج المختبر", "Lab results"),
          "/lab/backtest",
          tests.items.map((r) => ({ id: r.id, text: r.data.name, at: r.createdAt, href: `/lab/backtest?id=${r.id}` })),
        )}
        {block(
          L("مراجعات الذكاء الاصطناعي", "AI reviews"),
          "/journal/review",
          reviews.items.map((r) => ({
            id: r.id,
            text: r.data.summary || T({ ar: "مراجعة", en: "Review" }),
            at: r.updatedAt,
            href: `/journal/review?id=${r.data.tradeId}`,
          })),
        )}
      </div>
    </div>
  );
}
function Discipline() {
  const { L } = useL();
  const d = useDates();
  const mind = useRecords("psychology");
  const prog = useApi<ProgressData>("/progress");
  const perf = useApi<{ performance: Performance }>("/performance?mode=demo");
  const mistakes = perf.data?.performance.mistakes ?? [];
  const r = prog.data?.routine;
  return (
    <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
      <Card
        title={L("الروتين هذا الأسبوع", "Routine this week")}
        actions={
          <Link className="btn-ghost" href="/routine">
            {L("فتح", "Open")}
          </Link>
        }
      >
        {r?.due ? (
          <>
            <Bar value={(r.done / r.due) * 100} />
            <p className="num mt-2 text-sm">
              {r.done}/{r.due}
            </p>
          </>
        ) : (
          <p className="text-sm text-ink-3">{L("لا مهام مجدولة هذا الأسبوع.", "No tasks scheduled this week.")}</p>
        )}
      </Card>
      <Card
        title={L("حالتي النفسية (خاصة)", "State of mind (private)")}
        actions={
          <Link className="btn-ghost" href="/journal/psychology">
            {L("فتح", "Open")}
          </Link>
        }
      >
        {mind.items.length ? (
          <ul className="space-y-1.5 text-sm">
            {mind.items.slice(0, 5).map((m) => (
              <li key={m.id} className="flex justify-between">
                <span>
                  {L("التركيز", "Focus")} <span className="num">{m.data.scores.focus ?? "—"}</span>
                  {L("، القلق", ", anxiety")} <span className="num">{m.data.scores.anxiety ?? "—"}</span>
                </span>
                <span className="text-xs text-ink-3">{d.date(m.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{L("التسجيل اختياري.", "Recording is optional.")}</p>
        )}
      </Card>
      <Card
        title={L("أخطاء متكررة", "Recurring mistakes")}
        actions={
          <Link className="btn-ghost" href="/journal/lessons">
            {L("فتح", "Open")}
          </Link>
        }
      >
        {mistakes.length ? (
          <ul className="space-y-1.5 text-sm">
            {mistakes.slice(0, 5).map((m) => (
              <li key={m.key} className="flex justify-between">
                {m.key} <span className="num text-ink-3">{m.n}×</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{L("لم تسجل أخطاء بعد.", "No mistakes recorded yet.")}</p>
        )}
      </Card>
      <Card
        title={L("الأهداف", "Goals")}
        actions={
          <Link className="btn-ghost" href="/goals">
            {L("فتح", "Open")}
          </Link>
        }
      >
        <p className="text-sm text-ink-2">
          {L("تقدم أهدافك يُحسب من الالتزام والتعلم، لا من الربح.", "Goal progress is measured by discipline and learning, not profit.")}
        </p>
      </Card>
      <div className="lg:col-span-2">
        <Note>
          {L(
            "التوصيات هنا تعليمية لتحسين العادات، وليست تشخيصًا نفسيًا.",
            "Suggestions here are educational, to improve habits; they are not a psychological diagnosis.",
          )}
        </Note>
      </div>
    </div>
  );
}
interface Person {
  username: string;
  displayName: string;
}
function Social() {
  const { L, T } = useL();
  const q = useApi<Record<"following" | "followers" | "requests" | "blocked", Person[]>>("/social");
  const spaces = useApi<{ spaces: { id: string; kind: string; name: string; role: SpaceRole }[] }>("/spaces");
  const posts = useApi<{ posts: { id: string; title: string; body: string }[] }>("/posts?mine=1");
  const { run } = useAction();
  const list = (title: string, rows: Person[] | undefined, act?: (p: Person) => ReactNode) => (
    <Card key={title} title={`${title} (${rows?.length ?? 0})`}>
      <ul className="max-h-56 space-y-2 overflow-y-auto">
        {rows?.map((p) => (
          <li key={p.username} className="flex items-center gap-2 text-sm">
            <Link className="min-w-0 flex-1 truncate hover:underline" href={`/u/${p.username}`}>
              {p.displayName} <span className="text-ink-3">@{p.username}</span>
            </Link>
            {act?.(p)}
          </li>
        ))}
        {!rows?.length && <li className="text-sm text-ink-3">{L("لا أحد", "Nobody")}</li>}
      </ul>
    </Card>
  );
  const s = q.data;
  return (
    <div className="grid gap-x-8 gap-y-8 md:grid-cols-2">
      {!!s?.requests.length &&
        list(L("طلبات متابعة", "Follow requests"), s.requests, (p) => (
          <>
            <button
              className="btn-line"
              onClick={() => void run(() => call("POST", `/social/requests/${p.username}`, { accept: true })).then(() => q.reload())}
            >
              {L("قبول", "Accept")}
            </button>
            <button
              className="btn-ghost"
              onClick={() => void run(() => call("POST", `/social/requests/${p.username}`, { accept: false })).then(() => q.reload())}
            >
              {L("رفض", "Decline")}
            </button>
          </>
        ))}
      {list(L("المتابعون", "Followers"), s?.followers)}
      {list(L("أتابعهم", "Following"), s?.following, (p) => (
        <button className="btn-ghost" onClick={() => void run(() => call("DELETE", `/u/${p.username}/follow`)).then(() => q.reload())}>
          {L("إلغاء", "Unfollow")}
        </button>
      ))}
      <Card title={L("الغرف والفرق", "Rooms and teams")}>
        <ul className="space-y-2 text-sm">
          {spaces.data?.spaces.map((x) => (
            <li key={x.id} className="flex justify-between">
              <Link className="hover:underline" href={`/community/${x.kind === "team" ? "teams" : "rooms"}?id=${x.id}`}>
                {x.name}
              </Link>
              <Badge>{T(SPACE_ROLE_LABELS[x.role])}</Badge>
            </li>
          ))}
          {!spaces.data?.spaces.length && <li className="text-ink-3">{L("لم تنضم لأي مساحة.", "You haven't joined any.")}</li>}
        </ul>
      </Card>
      <Card title={L("ما شاركته", "What I shared")}>
        <ul className="space-y-2 text-sm">
          {posts.data?.posts.map((p) => (
            <li key={p.id}>
              <Link className="hover:underline" href={`/community?post=${p.id}`}>
                {p.title || p.body.slice(0, 80)}
              </Link>
            </li>
          ))}
          {!posts.data?.posts.length && <li className="text-ink-3">{L("لا منشورات.", "No posts.")}</li>}
        </ul>
      </Card>
      {!!s?.blocked.length &&
        list(L("محظورون", "Blocked"), s.blocked, (p) => (
          <button className="btn-ghost" onClick={() => void run(() => call("DELETE", `/u/${p.username}/block`)).then(() => q.reload())}>
            {L("إلغاء الحظر", "Unblock")}
          </button>
        ))}
    </div>
  );
}
function Admin({ m }: { m: Mine }) {
  const { L, T } = useL();
  const role = m.user.role;
  const links: [boolean, string, Words][] = [
    [can(role, "users.read"), "/admin?tab=users", ["المستخدمون والصلاحيات", "Users and roles"]],
    [can(role, "content.edit"), "/admin?tab=content", ["المحتوى", "Content"]],
    [can(role, "community.moderate"), "/admin?tab=reports", ["البلاغات", "Reports"]],
    [can(role, "engines.read"), "/admin/algorithms", ["محركات التحليل", "Engines"]],
    [can(role, "audit.read"), "/admin/security", ["الأمان وسجل التدقيق", "Security and audit"]],
    [can(role, "vault.manage"), "/intel", ["الخزنة الخاصة", "Private vault"]],
  ];
  return (
    <Card title={L("القسم الإداري", "Administration")} actions={<Badge>{T(ROLE_LABELS[role])}</Badge>}>
      <Facts
        rows={[
          [L("رقم المستخدم", "User id"), m.user.id],
          [L("حالة الحساب", "Account status"), L(...(STATUS_WORDS[m.user.status ?? "active"] ?? ["—", "—"]))],
          [L("الباقة", "Plan"), T(m.plan.name)],
        ]}
      />
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {links
          .filter(([ok]) => ok)
          .map(([, href, w]) => (
            <Link key={href} href={href} className="flex min-h-[40px] items-center border-b border-hair text-sm hover:underline">
              {L(...w)}
            </Link>
          ))}
      </div>
    </Card>
  );
}
function Inner() {
  const { L, T } = useL();
  const d = useDates();
  const app = useApp();
  const q = useApi<Mine>("/profile");
  const [tab, setTab] = useParam("tab");
  const [edit, setEdit] = useState(false);
  const id = useRecords("tradingIdentity");
  if (q.error) return <Failed error={q.error} retry={() => void q.reload()} />;
  if (!q.data) return <Loading rows={4} />;
  const { user: u, profile: p, plan } = q.data;
  const level = id.items[0]?.data.level;
  const cur = tab ?? "overview";
  return (
    <>
      {p.cover && <FileImage id={p.cover} alt="" className="mb-4 h-24 w-full rounded object-cover md:h-32" />}
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={u.displayName} own size={56} />
        <div className="min-w-0 flex-1 basis-[260px]">
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-xl font-semibold leading-8">
            <span className="break-words">{u.displayName}</span>
            {p.verified && (
              <span title={L("حساب موثق", "Verified")} className="self-center">
                <Icon name="check" size={17} className="text-ink-2" />
                <span className="sr-only">{L("حساب موثق", "Verified")}</span>
              </span>
            )}
            {u.username && (
              <bdi dir="ltr" className="text-sm font-normal text-ink-2">
                @{u.username}
              </bdi>
            )}
          </h1>
          <p className="flex flex-wrap items-center gap-x-4 text-xs leading-6 text-ink-2">
            <span className={u.status === "active" || !u.status ? "text-up-ink" : "text-warn-ink"}>
              {L(...(STATUS_WORDS[u.status ?? "active"] ?? ["—", "—"]))}
            </span>
            {level && (
              <span>
                {L("المستوى", "Level")} {L(...LEVEL[level])}
              </span>
            )}
            {u.member && <bdi className="num">{u.member}</bdi>}
            {p.country && <span>{p.country}</span>}
            <span>
              {L("انضم", "Joined")} {d.date(u.createdAt)}
            </span>
            <bdi>{p.tz ?? zoneOf(app)}</bdi>
            <span>{app.locale === "ar" ? "العربية" : "English"}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-line" href={`/u/${u.username}`}>
            {L("معاينة الملف العام", "See public profile")}
          </Link>
          <button className="btn" onClick={() => setEdit(true)}>
            {L("تعديل الملف", "Edit profile")}
          </button>
        </div>
      </header>
      {(p.bio || !!p.links?.length) && (
        <div className="mb-5 max-w-[70ch] text-sm leading-7">
          {p.bio && <p className="whitespace-pre-line break-words">{p.bio}</p>}
          {!!p.links?.length && (
            <p className="flex flex-wrap gap-x-4">
              {p.links.map((x) => (
                <a key={x.url} className="underline underline-offset-4" href={x.url} target="_blank" rel="noopener noreferrer">
                  {x.label}
                </a>
              ))}
            </p>
          )}
        </div>
      )}
      <Tabs
        value={cur}
        onChange={(t) => setTab(t === "overview" ? undefined : t)}
        items={[
          { id: "overview", label: L("نظرة عامة", "Overview") },
          { id: "performance", label: L("الأداء", "Performance") },
          { id: "demo", label: L("حسابات الديمو", "Demo accounts") },
          { id: "risk", label: L("المخاطر", "Risk") },
          { id: "analyses", label: L("التحليلات", "Analyses") },
          { id: "learning", label: L("التعليم", "Learning") },
          { id: "discipline", label: L("الانضباط", "Discipline") },
          { id: "community", label: L("المجتمع", "Community") },
          { id: "platform", label: L("التخصيص", "Customise") },
          { id: "plan", label: L("العضوية", "Membership") },
          { id: "security", label: L("الخصوصية والأمان", "Privacy and security") },
          ...(isStaff(u.role) ? [{ id: "admin", label: L("الإدارة", "Administration") }] : []),
        ]}
      />
      <div className="mt-6">
        {cur === "overview" && <Overview m={q.data} go={setTab} />}
        {cur === "performance" && <PerformancePanel />}
        {cur === "demo" && <DemoView />}
        {cur === "risk" && (
          <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
            <RiskCard />
            <Breaches />
          </div>
        )}
        {cur === "analyses" && <Saved />}
        {cur === "learning" && (
          <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
            <CoachPanel />
            <div className="space-y-8">
              <PlacementCard />
              <Strengths />
            </div>
            <div className="lg:col-span-2">
              <ProgressPanel />
            </div>
          </div>
        )}
        {cur === "discipline" && <Discipline />}
        {cur === "community" && <Social />}
        {cur === "platform" && <AppearancePanel />}
        {cur === "plan" && <PlanPanel />}
        {cur === "security" && (
          <div className="space-y-8">
            <SecurityPanel />
            <PrivacyCard m={q.data} reload={() => void q.reload()} />
          </div>
        )}
        {cur === "admin" && isStaff(u.role) && <Admin m={q.data} />}
      </div>
      {cur === "overview" && (
        <p className="mt-4 text-xs text-ink-3">
          {L("الباقة", "Plan")}: {T(plan.name)}. {L("البريد", "Email")}: <span dir="ltr">{u.email}</span> (
          {L("لا يظهر لأحد", "shown to nobody")})
        </p>
      )}
      {edit && <EditProfile m={q.data} onClose={() => setEdit(false)} onSaved={() => void q.reload()} />}
    </>
  );
}
function Strengths() {
  const { L } = useL();
  const q = useRecords("tradingIdentity");
  const { run } = useAction();
  const r = q.items[0];
  const d = r?.data;
  const set = (k: "strengths" | "weaknesses") => (v: string[]) =>
    void run(() => q.save({ ...(d ?? {}), [k]: v } as Parameters<typeof q.save>[0], r));
  return (
    <Card title={L("القوة وما أحسّنه", "Strengths and what I'm improving")}>
      <span className="label">{L("نقاط القوة", "Strengths")}</span>
      <ListInput value={d?.strengths ?? []} onChange={set("strengths")} />
      <span className="label mt-3">{L("ما أعمل على تحسينه", "What I'm improving")}</span>
      <ListInput value={d?.weaknesses ?? []} onChange={set("weaknesses")} />
    </Card>
  );
}
export const ProfileView = () => (
  <Private>
    <Inner />
  </Private>
);

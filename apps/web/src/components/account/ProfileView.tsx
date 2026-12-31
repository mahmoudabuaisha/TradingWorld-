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
import { Icon, type IconName } from "../Icon";
import { AssetIcon } from "../ui/AssetIcon";
import { LineChart, Ring } from "../ui/charts";
import { Avatar, FileImage, UploadButton, useMyAvatar } from "../ui/files";
import {
  Badge,
  Bar,
  Card,
  Dialog,
  Empty,
  Failed,
  Field,
  fmt,
  ListInput,
  Loading,
  money,
  Note,
  PageHead,
  Private,
  signClass,
  Stat,
  Tabs,
  useAction,
  useDates,
  useL,
} from "../ui/kit";
import { RecordDialog, type FieldDef, type Words } from "../ui/form";
import { EarthCover } from "./EarthCover";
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
      icon="edit"
      onClose={onClose}
      footer={
        <button className="btn" disabled={busy || f.displayName.trim().length < 2} onClick={save}>
          {L("حفظ", "Save")}
        </button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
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
            <span className="relative block h-16 w-28 overflow-hidden rounded border border-hair">
              <EarthCover />
            </span>
          )}
          <div className="flex flex-col gap-1">
            <UploadButton accept="image/png,image/jpeg,image/webp" onDone={(x) => setF({ ...f, cover: x.id })}>
              {L("صورة الغلاف", "Cover")}
            </UploadButton>
            {f.cover && (
              <button className="btn-ghost" onClick={() => setF({ ...f, cover: null })}>
                {L("الغلاف الأصلي", "Default cover")}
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
              <li key={i} className="raised flex items-center gap-2 px-3 py-1.5 text-sm">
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
  const line = (icon: IconName, a: string, e: string, v: ReactNode[] | undefined) => (
    <li className="raised flex flex-wrap items-center gap-2 px-3 py-2.5">
      <Icon name={icon} size={17} className="text-accent" />
      <span className="text-sm">{L(a, e)}</span>
      <span className="ms-auto flex flex-wrap justify-end gap-1.5">
        {v?.length ? v : <span className="text-xs text-ink-3">{L("لم يُحدد", "Not set")}</span>}
      </span>
    </li>
  );
  const chips = (v?: string[]) =>
    v?.map((x) => (
      <span key={x} className="chip">
        {x}
      </span>
    ));
  return (
    <Card
      title={L("الهوية التداولية", "Trading identity")}
      icon="card"
      actions={
        <button className="btn-ghost" onClick={() => setEdit(true)}>
          <Icon name="edit" size={14} />
          {L("تعديل", "Edit")}
        </button>
      }
    >
      <ul className="space-y-2">
        {line(
          "layers",
          "الأصول المفضلة",
          "Instruments",
          d?.assets.map((s) => (
            <span key={s} className="chip">
              <AssetIcon symbol={s} size={14} />
              {s}
            </span>
          )),
        )}
        {line("clock", "الجلسات المفضلة", "Sessions", chips(d?.sessions.map((s) => L(...SESSION_WORDS[s]!))))}
        {line("analysis", "مدارس التحليل", "Schools", chips(d?.schools))}
        {line("monitor", "الفريمات", "Timeframes", chips(d?.timeframes))}
        {line(
          "trend",
          "الأسلوب والخبرة",
          "Style and experience",
          chips([d?.style ? L(...STYLE[d.style]!) : "", d?.years !== undefined ? `${d.years} ${L("سنوات", "years")}` : ""].filter(Boolean)),
        )}
      </ul>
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
    <Card title={L("من يرى ماذا؟", "Who sees what?")} icon="eye">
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
    <Card title={L("سجل تجاوز الحدود (ديمو)", "Limits crossed (demo)")} icon="warning">
      {list.length ? (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
          {list.slice(0, 50).map((b, i) => (
            <li key={i} className="raised flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <Link className="hover:text-accent-ink" href={`/journal?id=${b.tradeId}`}>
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
  const row = (a: string, e: string, v: string | undefined) => (
    <li className="flex items-center justify-between gap-2 border-b border-hair py-2.5 last:border-0">
      <span className="text-sm">{L(a, e)}</span>
      {v ? (
        <span className="num rounded border border-accent-line bg-accent-wash px-2.5 py-0.5 text-sm text-accent-ink">{v}</span>
      ) : (
        <span className="text-xs text-ink-3">{L("لم يُحدد", "Not set")}</span>
      )}
    </li>
  );
  return (
    <Card
      title={L("إدارة المخاطر", "Risk management")}
      icon="scale"
      actions={
        <button className="btn-ghost" onClick={() => setEdit(true)}>
          {L("تعديل", "Edit")}
        </button>
      }
    >
      <ul>
        {row("حد المخاطرة لكل صفقة", "Risk per trade", rules?.perTradePercent ? `${rules.perTradePercent}%` : undefined)}
        {row("حد المخاطرة اليومي", "Risk per day", rules?.perDayPercent ? `${rules.perDayPercent}%` : undefined)}
        {row("أقصى خسارة يومية", "Most daily loss", rules?.maxDailyLoss ? String(rules.maxDailyLoss) : undefined)}
        {row("أقصى عدد صفقات", "Most trades a day", rules?.maxTrades ? String(rules.maxTrades) : undefined)}
      </ul>
      {!!rules?.stopRules.length && <Facts rows={[[L("أتوقف عندما", "I stop when"), rules.stopRules]]} />}
      <Link className="btn-line mt-3 w-full" href="/tools/risk">
        {L("فتح الحاسبة", "Open calculator")}
      </Link>
      {edit && <RiskRulesDialog onClose={() => setEdit(false)} />}
    </Card>
  );
}
function Overview({ go }: { go: (t: string) => void }) {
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
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <button className="tile flex items-center gap-3 text-start" onClick={() => go("demo")}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-ink-2">{L("الحساب التجريبي", "Demo account")}</span>
            <span className="num block truncate text-xl font-semibold sm:text-2xl">{main ? money(main.balance, main.currency) : "—"}</span>
            <span className="text-xs text-ink-3">{main ? L("رصيد افتراضي", "Virtual money") : L("أنشئ حسابًا", "Create one")}</span>
          </span>
          <Icon name="monitor" size={30} className="hidden text-accent sm:block" />
        </button>
        <button className="tile flex items-center gap-3 text-start" onClick={() => go("performance")}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-ink-2">{L("الالتزام بالخطة", "Following the plan")}</span>
            <span className="num block text-xl font-semibold sm:text-2xl">{adher === null ? "—" : `${Math.round(adher * 100)}%`}</span>
            <span className="text-xs text-ink-3">
              {adher === null
                ? L("يظهر بعد أول صفقة موثقة", "After your first documented trade")
                : L("من صفقات الديمو", "From demo trades")}
            </span>
          </span>
          <span className="hidden sm:block">
            <Ring value={adher === null ? null : Math.round(adher * 100)} size={46} />
          </span>
        </button>
        <button className="tile flex items-center gap-3 text-start" onClick={() => go("learning")}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-ink-2">{L("المستوى التعليمي", "Learning level")}</span>
            <span className="block text-xl font-semibold text-accent-ink sm:text-2xl">{level ? L(...LEVEL[level]) : "—"}</span>
            <span className="text-xs text-ink-3">{level ? "" : L("حدّده باختبار قصير", "Find it with a short test")}</span>
          </span>
          <Icon name="cap" size={30} className="hidden text-accent sm:block" />
        </button>
        <Link className="tile flex items-center gap-3" href="/progress">
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-ink-2">{L("الإنجازات", "Achievements")}</span>
            <span className="num block text-xl font-semibold sm:text-2xl">{prog.data ? got : "—"}</span>
          </span>
          <Icon name="trophy" size={30} className="hidden text-accent sm:block" />
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.55fr]">
        <IdentityCard />
        <Card
          title={L("الأداء التجريبي", "Demo performance")}
          icon="trend"
          actions={
            <button className="btn-ghost" onClick={() => go("performance")}>
              {L("التفاصيل", "Details")}
            </button>
          }
        >
          {curve.length > 1 ? (
            <>
              <div className="mb-3 flex flex-wrap gap-5">
                <Stat
                  label={L("صافي النتائج", "Net result")}
                  value={
                    <span className={`num ${signClass(p!.net)}`}>
                      {p!.curveUnit === "money" ? money(p!.net, main?.currency ?? "USD", true) : "—"}
                    </span>
                  }
                />
                <Stat label={L("مجموع R", "Total R")} value={<span className={`num ${signClass(p!.totalR)}`}>{fmt(p!.totalR)}</span>} />
              </div>
              <LineChart
                points={curve}
                height={230}
                zero
                unit={p!.curveUnit === "R" ? "R" : main?.currency}
                label={L("تطور النتائج في الديمو", "Demo result over time")}
              />
              <p className="mt-1 text-xs text-ink-3">
                {L("حساب محاكاة، ولا يمثل أرباحًا مضمونة.", "A simulated account; not a promise of profit.")}
              </p>
            </>
          ) : (
            <Empty
              icon="trend"
              title={L("لا نتائج بعد", "No results yet")}
              text={L("يبدأ الرسم بعد إغلاق صفقتين في الديمو.", "The chart starts after two closed demo trades.")}
              action={
                <button className="btn-line" onClick={() => go("demo")}>
                  {L("إلى الديمو", "To the demo")}
                </button>
              }
            />
          )}
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title={L("التقدم التعليمي", "Learning")} icon="learn">
          {coach.data?.total ? (
            <>
              <p className="mb-2 flex items-baseline justify-between">
                <span className="text-sm text-ink-2">{L("الدروس المكتملة", "Lessons done")}</span>
                <span className="num text-xl font-semibold text-accent-ink">
                  {Math.round((coach.data.completed / coach.data.total) * 100)}%
                </span>
              </p>
              <Bar value={(coach.data.completed / coach.data.total) * 100} />
              {coach.data.next && (
                <p className="mt-3 text-sm text-ink-2">
                  {L("التالي", "Next")}: {T(coach.data.next.title)}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-3">{L("لا دروس معتمدة بعد.", "No approved lessons yet.")}</p>
          )}
          <Link className="btn mt-4 w-full" href="/academy">
            {L("متابعة التعلم", "Keep learning")}
          </Link>
        </Card>
        <RiskCard />
        <Card title={L("التحليلات المحفوظة", "Saved analyses")} icon="bookmark">
          {analyses.items.length ? (
            <ul className="divide-y divide-hair">
              {analyses.items.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <Link href={`/chart?analysis=${a.id}`} className="flex items-center gap-2 py-2.5 hover:text-accent-ink">
                    <AssetIcon symbol={a.data.symbol} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{a.data.title}</span>
                      <span className="text-xs text-ink-3">{d.date(a.updatedAt)}</span>
                    </span>
                    <Icon name="chevron" size={14} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">{L("احفظ أول تحليل من مركز التحليل.", "Save your first analysis from the chart.")}</p>
          )}
          <button className="btn-line mt-3 w-full" onClick={() => go("analyses")}>
            {L("عرض الكل", "Show all")}
          </button>
        </Card>
        <Card title={L("الخصوصية والأمان", "Privacy and security")} icon="shield">
          <div className="grid place-items-center py-2 text-center">
            <Icon name="shield" size={52} className={user?.twoFactor ? "text-accent" : "text-ink-3"} />
            <p className={`mt-2 font-semibold ${user?.twoFactor ? "text-up-ink" : "text-warn-ink"}`}>
              {user?.twoFactor
                ? L("حسابك محمي بخطوتين", "Protected by two steps")
                : L("فعّل التحقق بخطوتين", "Turn on two-step verification")}
            </p>
          </div>
          <button className="btn-line mt-3 w-full" onClick={() => go("security")}>
            {L("إدارة الأمان والخصوصية", "Manage security and privacy")}
          </button>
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
  const block = (title: string, icon: IconName, href: string, rows: { id: string; text: string; at: number; href: string }[]) => (
    <Card
      key={title}
      title={title}
      icon={icon}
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
              <Link className="flex justify-between gap-3 py-2 hover:text-accent-ink" href={r.href}>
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
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 lg:grid-cols-6">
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
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {block(
          L("التحليلات المحفوظة", "Saved analyses"),
          "bookmark",
          "/snapshots?tab=analysis",
          analyses.items.map((r) => ({
            id: r.id,
            text: `${r.data.symbol} ${r.data.timeframe} · ${r.data.title}`,
            at: r.updatedAt,
            href: `/chart?analysis=${r.id}`,
          })),
        )}
        {block(
          L("استراتيجياتي", "My strategies"),
          "target",
          "/strategies",
          strategies.items.map((r) => ({ id: r.id, text: r.data.name, at: r.updatedAt, href: `/strategies?id=${r.id}` })),
        )}
        {block(
          L("نتائج المختبر", "Lab results"),
          "lab",
          "/lab/backtest",
          tests.items.map((r) => ({ id: r.id, text: r.data.name, at: r.createdAt, href: `/lab/backtest?id=${r.id}` })),
        )}
        {block(
          L("مراجعات الذكاء الاصطناعي", "AI reviews"),
          "spark",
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
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        title={L("الروتين هذا الأسبوع", "Routine this week")}
        icon="calendar"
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
        icon="brain"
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
                  {L("التركيز", "Focus")} <span className="num">{m.data.scores.focus ?? "—"}</span> · {L("القلق", "Anxiety")}{" "}
                  <span className="num">{m.data.scores.anxiety ?? "—"}</span>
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
        icon="warning"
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
        icon="target"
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
  const list = (title: string, icon: IconName, rows: Person[] | undefined, act?: (p: Person) => ReactNode) => (
    <Card key={title} title={`${title} (${rows?.length ?? 0})`} icon={icon}>
      <ul className="max-h-56 space-y-2 overflow-y-auto">
        {rows?.map((p) => (
          <li key={p.username} className="flex items-center gap-2 text-sm">
            <Link className="min-w-0 flex-1 truncate hover:text-accent-ink" href={`/u/${p.username}`}>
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
    <div className="grid gap-4 md:grid-cols-2">
      {!!s?.requests.length &&
        list(L("طلبات متابعة", "Follow requests"), "bell", s.requests, (p) => (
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
      {list(L("المتابعون", "Followers"), "user", s?.followers)}
      {list(L("أتابعهم", "Following"), "user", s?.following, (p) => (
        <button className="btn-ghost" onClick={() => void run(() => call("DELETE", `/u/${p.username}/follow`)).then(() => q.reload())}>
          {L("إلغاء", "Unfollow")}
        </button>
      ))}
      <Card title={L("الغرف والفرق", "Rooms and teams")} icon="community">
        <ul className="space-y-2 text-sm">
          {spaces.data?.spaces.map((x) => (
            <li key={x.id} className="flex justify-between">
              <Link className="hover:text-accent-ink" href={`/community/${x.kind === "team" ? "teams" : "rooms"}?id=${x.id}`}>
                {x.name}
              </Link>
              <Badge>{T(SPACE_ROLE_LABELS[x.role])}</Badge>
            </li>
          ))}
          {!spaces.data?.spaces.length && <li className="text-ink-3">{L("لم تنضم لأي مساحة.", "You haven't joined any.")}</li>}
        </ul>
      </Card>
      <Card title={L("ما شاركته", "What I shared")} icon="chat">
        <ul className="space-y-2 text-sm">
          {posts.data?.posts.map((p) => (
            <li key={p.id}>
              <Link className="hover:text-accent-ink" href={`/community?post=${p.id}`}>
                {p.title || p.body.slice(0, 80)}
              </Link>
            </li>
          ))}
          {!posts.data?.posts.length && <li className="text-ink-3">{L("لا منشورات.", "No posts.")}</li>}
        </ul>
      </Card>
      {!!s?.blocked.length &&
        list(L("محظورون", "Blocked"), "lock", s.blocked, (p) => (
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
  const links: [boolean, string, Words, IconName][] = [
    [can(role, "users.read"), "/admin?tab=users", ["المستخدمون والصلاحيات", "Users and roles"], "user"],
    [can(role, "content.edit"), "/admin?tab=content", ["المحتوى", "Content"], "learn"],
    [can(role, "community.moderate"), "/admin?tab=reports", ["البلاغات", "Reports"], "flag"],
    [can(role, "engines.read"), "/admin/algorithms", ["محركات التحليل", "Engines"], "layers"],
    [can(role, "audit.read"), "/admin/security", ["الأمان وسجل التدقيق", "Security and audit"], "shield"],
    [can(role, "vault.manage"), "/intel", ["الخزنة الخاصة", "Private vault"], "lock"],
  ];
  return (
    <Card title={L("القسم الإداري", "Administration")} icon="admin" actions={<Badge tone="gold">{T(ROLE_LABELS[role])}</Badge>}>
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
          .map(([, href, w, icon]) => (
            <Link key={href} href={href} className="tile flex items-center gap-2 text-sm font-semibold">
              <Icon name={icon} size={17} className="text-accent" />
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
  const meta = (icon: IconName, text: ReactNode) => (
    <span className="flex items-center gap-1.5 text-sm text-ink-2">
      <Icon name={icon} size={15} className="text-accent" />
      {text}
    </span>
  );
  return (
    <>
      <PageHead
        icon="user"
        title={
          <span className="flex flex-wrap items-center gap-3">
            {L("الملف الشخصي", "Profile")}
            <Badge tone="gold">
              <Icon name="lock" size={13} />
              {L("عرض خاص", "Private view")}
            </Badge>
          </span>
        }
        sub={L("إدارة ملفك ومتابعة أدائك التعليمي والتداولي.", "Manage your profile and follow your learning and trading.")}
        actions={
          <>
            <button className="btn" onClick={() => setEdit(true)}>
              <Icon name="edit" size={16} />
              {L("تعديل الملف", "Edit profile")}
            </button>
            <Link className="btn-line" href={`/u/${u.username}`}>
              <Icon name="external" size={16} />
              {L("معاينة الملف العام", "See public profile")}
            </Link>
          </>
        }
      />
      <section className="card relative mb-4 overflow-hidden border-accent-line">
        <div className="absolute inset-0">
          {p.cover ? <FileImage id={p.cover} alt="" className="h-full w-full object-cover opacity-60" /> : <EarthCover />}
        </div>
        <div className="absolute inset-0 bg-gradient-to-l from-transparent via-panel/40 to-panel/90 ltr:bg-gradient-to-r" />
        <div className="relative flex flex-wrap items-center gap-5 p-5 sm:min-h-[180px] sm:p-7">
          <span className="rounded-full ring-2 ring-accent">
            <Avatar name={u.displayName} own size={104} />
          </span>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-2xl font-semibold sm:text-3xl">
              {u.displayName}
              {p.verified && (
                <span title={L("حساب موثق", "Verified")}>
                  <Icon name="check" size={20} className="text-accent" />
                </span>
              )}
            </h2>
            {u.username && (
              <p className="text-ink-2">
                <bdi dir="ltr">@{u.username}</bdi>
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {level && (
                <Badge tone="gold">
                  {L("المستوى", "Level")}: {L(...LEVEL[level])}
                </Badge>
              )}
              {meta("card", <span className="num">{u.member}</span>)}
              {p.country && meta("pin", p.country)}
              {meta("calendar", `${L("انضم", "Joined")} ${d.date(u.createdAt)}`)}
              {meta("clock", p.tz ?? zoneOf(app))}
              {meta("sync", app.locale === "ar" ? "العربية" : "English")}
              <Badge tone={u.status === "active" || !u.status ? "up" : "warn"}>
                {L(...(STATUS_WORDS[u.status ?? "active"] ?? ["—", "—"]))}
              </Badge>
            </div>
            {p.bio && <p className="mt-3 max-w-xl whitespace-pre-line text-sm leading-7">{p.bio}</p>}
            {!!p.links?.length && (
              <div className="mt-2 flex flex-wrap gap-2">
                {p.links.map((x) => (
                  <a key={x.url} className="chip hover:border-accent" href={x.url} target="_blank" rel="noopener noreferrer">
                    <Icon name="link" size={12} />
                    {x.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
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
      <div className="mt-4">
        {cur === "overview" && <Overview go={setTab} />}
        {cur === "performance" && <PerformancePanel />}
        {cur === "demo" && <DemoView />}
        {cur === "risk" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <RiskCard />
            <Breaches />
          </div>
        )}
        {cur === "analyses" && <Saved />}
        {cur === "learning" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <CoachPanel />
            <div className="space-y-4">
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
          <div className="space-y-4">
            <SecurityPanel />
            <PrivacyCard m={q.data} reload={() => void q.reload()} />
          </div>
        )}
        {cur === "admin" && isStaff(u.role) && <Admin m={q.data} />}
      </div>
      {cur === "overview" && (
        <p className="mt-4 text-xs text-ink-3">
          {L("الباقة", "Plan")}: {T(plan.name)} · {L("البريد", "Email")}: <span dir="ltr">{u.email}</span> (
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
    <Card title={L("القوة وما أحسّنه", "Strengths and what I'm improving")} icon="scale">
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

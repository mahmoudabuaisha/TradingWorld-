"use client";
import type { AdminBackups } from "@/lib/api";

const hoursAgo = (iso: string) => (Date.now() - Date.parse(iso)) / 36e5;
type Say = (ar: string, en: string) => string;
const age = (iso: string, L: Say) => {
  const h = hoursAgo(iso);
  const m = Math.max(0, Math.round(h * 60));
  if (h < 1) return L(`قبل ${m} دقيقة`, `${m} min ago`);
  if (h < 48) return L(`قبل ${h.toFixed(1)} ساعة`, `${h.toFixed(1)} h ago`);
  return L(`قبل ${(h / 24).toFixed(1)} يوم`, `${(h / 24).toFixed(1)} days ago`);
};
const DAYS: Record<string, string> = {
  sunday: "الأحد",
  monday: "الاثنين",
  tuesday: "الثلاثاء",
  wednesday: "الأربعاء",
  thursday: "الخميس",
  friday: "الجمعة",
  saturday: "السبت",
  sun: "الأحد",
  mon: "الاثنين",
  tue: "الثلاثاء",
  wed: "الأربعاء",
  thu: "الخميس",
  fri: "الجمعة",
  sat: "السبت",
  weekly: "أسبوعيًا",
  daily: "يوميًا",
  off: "متوقف",
};
const wordsAr = (s: string) => s.replace(/[a-z]+/gi, (w) => DAYS[w.toLowerCase()] ?? w);
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** OPS-02 — the backup job as the admin sees it: last backup, last restore drill, and anything to act on. */
export function BackupPanel({ data, L }: { data: AdminBackups; L: Say }) {
  const { status: s, problems, policy: p } = data;
  const ok = problems.length === 0;
  return (
    <section className="sheet p-4 md:col-span-2" aria-labelledby="backups-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span id="backups-h" className="eyebrow">
          {L("النسخ الاحتياطي", "Backups")}
        </span>
        <span className={`chip ${ok ? "text-up-ink" : "text-stamp"}`}>{ok ? L("سليم", "OK") : L("يحتاج انتباهًا", "NEEDS ATTENTION")}</span>
      </div>

      {problems.length > 0 && (
        <ul className="mt-2 space-y-1 border-s-2 border-s-stamp ps-3 text-xs" role="status">
          {problems.map((x) => (
            <li key={x} className="mono text-stamp">
              {x === "no backup has been taken yet" ? L("لم تُؤخذ أي نسخة احتياطية بعد", "No backup has been taken yet") : x}
            </li>
          ))}
        </ul>
      )}

      {data.database && (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 text-xs">
            <div className="eyebrow">{L("آخر نسخة", "Last backup")}</div>
            {s?.lastBackup ? (
              <>
                <div className="mono">
                  {age(s.lastBackup.at, L)} · {mb(s.lastBackup.bytes)} · {(s.lastBackup.durationMs / 1000).toFixed(1)}S
                </div>
                <div className="flex flex-wrap gap-1">
                  <span className={`chip ${s.lastBackup.encrypted ? "text-up-ink" : "text-stamp"}`}>
                    {s.lastBackup.encrypted ? L("مشفّرة", "Encrypted") : L("غير مشفّرة", "Not encrypted")}
                  </span>
                  <span className={`chip ${s.lastBackup.remote ? "text-up-ink" : "text-stamp"}`}>
                    {s.lastBackup.remote ? L("لها نسخة خارجية", "Off-site copy") : L("على الخادم فقط", "On this server only")}
                  </span>
                </div>
                <div dir="ltr" className="mono truncate text-2xs text-ink-3" title={s.lastBackup.file}>
                  {s.lastBackup.file}
                </div>
              </>
            ) : (
              <div className="text-ink-3">{L("لا توجد نسخة بعد.", "None yet.")}</div>
            )}
            {s?.lastFailure && (!s.lastBackup || Date.parse(s.lastFailure.at) > Date.parse(s.lastBackup.at)) && (
              <div className="mono text-2xs text-stamp">
                {L("فشل", "Failed")} {age(s.lastFailure.at, L)}: {s.lastFailure.error}
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <div className="eyebrow">{L("آخر اختبار استرجاع", "Last restore drill")}</div>
            {s?.lastDrill ? (
              <>
                <div className="mono">
                  <span className={s.lastDrill.ok ? "text-up-ink" : "text-stamp"}>
                    {s.lastDrill.ok ? L("نجح", "Passed") : L("فشل", "Failed")}
                  </span>{" "}
                  · {age(s.lastDrill.startedAt, L)} · {s.lastDrill.source}
                </div>
                <div className="mono text-2xs text-ink-2">
                  {L("زمن الاسترجاع", "Restore time")} <bdi>{(s.lastDrill.restoreMs / 1000).toFixed(1)}S</bdi> ·{" "}
                  {L("عمر النسخة عند الاختبار", "Backup age when drilled")} <bdi>{s.lastDrill.backupAgeHours}H</bdi>
                </div>
                <ul className="flex flex-wrap gap-1">
                  {s.lastDrill.checks.map((c) => (
                    <li key={c.name} title={c.detail} className={`chip ${c.ok ? "text-up-ink" : "text-stamp"}`}>
                      {c.ok ? "✓" : "✗"} {c.name.toUpperCase()}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="text-ink-3">{L("لم يُجرَ اختبار بعد.", "No drill has run yet.")}</div>
            )}
          </div>
        </div>
      )}

      <p className="mt-3 border-t border-hair pt-2 text-2xs text-ink-3">
        <span>
          {L("يوميًا الساعة", "Daily at")} <bdi>{p.at}</bdi> UTC · {L("اختبار الاسترجاع", "Restore drill")}:{" "}
          <bdi>{L(wordsAr(p.drill), p.drill)}</bdi> ·{" "}
          {L(
            `تُحفظ ${p.keep.daily} يومية و${p.keep.weekly} أسبوعية و${p.keep.monthly} شهرية`,
            `Keeps ${p.keep.daily} daily, ${p.keep.weekly} weekly, ${p.keep.monthly} monthly`,
          )}{" "}
          · {p.encrypted ? L("مشفّرة", "Encrypted") : L("بلا تشفير", "Not encrypted")} ·{" "}
          {p.offsite ? (
            <>
              {L("نسخة خارجية", "Off-site")}: <bdi>{p.offsite}</bdi>
            </>
          ) : (
            L("بلا نسخة خارجية", "No off-site copy")
          )}
        </span>
        {" · "}
        {L("التشغيل في حاوية backup مستقلة؛ الدليل في docs/13.", "Runs in its own backup container; runbook in docs/13.")}
      </p>
    </section>
  );
}

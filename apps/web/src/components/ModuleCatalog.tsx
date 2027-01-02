"use client";
import Link from "next/link";
import { ATLASES } from "@tradingworld/shared";
import { useMounted } from "@/hooks/useApi";
import { useApp } from "@/store/useApp";
import { visibleModules } from "./shell/nav";
import { Card, Loading, PageHead, useL } from "./ui/kit";

/** Every section this person can open, by area. */
export function ModuleCatalog() {
  const { L, ar } = useL();
  const mounted = useMounted();
  const role = useApp((s) => s.user?.role);
  if (!mounted) return <Loading />;
  return (
    <>
      <PageHead
        title={L("كل الأقسام", "All sections")}
        sub={L("خريطة المنصة كاملة وفق صلاحياتك.", "The whole platform, within your permissions.")}
      />
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        {ATLASES.map((a) => ({ a, list: visibleModules(a.id, role) }))
          .filter((x) => x.list.length)
          .map(({ a, list }) => (
            <Card key={a.id} title={ar ? a.nameAr : a.nameEn}>
              <ul className="-mx-2">
                {list.map((m) => (
                  <li key={m.id}>
                    <Link href={m.route} className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-hover">
                      {ar ? m.nameAr : m.nameEn}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      </div>
    </>
  );
}

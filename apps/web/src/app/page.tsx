import { Suspense } from "react";
import { DailySheet } from "@/components/daily/DailySheet";

export default function Page() {
  return (
    <Suspense>
      <DailySheet />
    </Suspense>
  );
}

import { Suspense } from "react";
import { Stopwatch } from "@/components/tools/TimerTools";

export default function Page() {
  return (
    <Suspense>
      <Stopwatch />
    </Suspense>
  );
}

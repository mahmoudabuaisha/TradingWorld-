import { Suspense } from "react";
import { Timer } from "@/components/tools/TimerTools";

export default function Page() {
  return (
    <Suspense>
      <Timer />
    </Suspense>
  );
}

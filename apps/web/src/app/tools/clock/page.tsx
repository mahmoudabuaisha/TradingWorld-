import { Suspense } from "react";
import { TradingClock } from "@/components/tools/TradingClock";

export default function Page() {
  return (
    <Suspense>
      <TradingClock />
    </Suspense>
  );
}

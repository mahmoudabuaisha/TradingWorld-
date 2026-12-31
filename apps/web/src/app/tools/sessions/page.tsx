import { Suspense } from "react";
import { SessionsView } from "@/components/tools/TradingClock";

export default function Page() {
  return (
    <Suspense>
      <SessionsView />
    </Suspense>
  );
}

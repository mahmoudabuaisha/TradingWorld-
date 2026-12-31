import { Suspense } from "react";
import { MarketsView } from "@/components/markets/MarketsView";

export default function Page() {
  return (
    <Suspense>
      <MarketsView />
    </Suspense>
  );
}

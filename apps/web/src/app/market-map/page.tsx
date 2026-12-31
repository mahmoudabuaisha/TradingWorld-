import { Suspense } from "react";
import { MarketMapView } from "@/components/markets/MarketMap";

export default function Page() {
  return (
    <Suspense>
      <MarketMapView />
    </Suspense>
  );
}

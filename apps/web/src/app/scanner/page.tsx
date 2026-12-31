import { Suspense } from "react";
import { ScannerView } from "@/components/markets/ScannerView";

export default function Page() {
  return (
    <Suspense>
      <ScannerView />
    </Suspense>
  );
}

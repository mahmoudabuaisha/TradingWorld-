import { Suspense } from "react";
import { PerformanceView } from "@/components/journal/PerformanceView";

export default function Page() {
  return (
    <Suspense>
      <PerformanceView />
    </Suspense>
  );
}

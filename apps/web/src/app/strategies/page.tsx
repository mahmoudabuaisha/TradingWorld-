import { Suspense } from "react";
import { StrategiesView } from "@/components/work/StrategiesView";

export default function Page() {
  return (
    <Suspense>
      <StrategiesView />
    </Suspense>
  );
}

import { Suspense } from "react";
import { ChartWorkspace } from "@/components/chart/ChartWorkspace";

export default function Page() {
  return (
    <Suspense>
      <ChartWorkspace />
    </Suspense>
  );
}

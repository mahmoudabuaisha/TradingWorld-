import { Suspense } from "react";
import { RiskCalculator } from "@/components/tools/RiskCalculator";

export default function Page() {
  return (
    <Suspense>
      <RiskCalculator mode="position" />
    </Suspense>
  );
}

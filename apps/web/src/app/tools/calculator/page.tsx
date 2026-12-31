import { Suspense } from "react";
import { CalculatorView } from "@/components/tools/Calculators";

export default function Page() {
  return (
    <Suspense>
      <CalculatorView />
    </Suspense>
  );
}

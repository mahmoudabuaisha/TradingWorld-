import { Suspense } from "react";
import { StrategyLab } from "@/components/lab/StrategyLab";

export default function Page() {
  return (
    <Suspense>
      <StrategyLab />
    </Suspense>
  );
}

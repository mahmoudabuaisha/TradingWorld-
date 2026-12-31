import { Suspense } from "react";
import { BacktestView } from "@/components/lab/BacktestView";

export default function Page() {
  return (
    <Suspense>
      <BacktestView />
    </Suspense>
  );
}

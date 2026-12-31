import { Suspense } from "react";
import { PatternsView } from "@/components/lab/PatternsView";

export default function Page() {
  return (
    <Suspense>
      <PatternsView />
    </Suspense>
  );
}

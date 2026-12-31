import { Suspense } from "react";
import { ReplayView } from "@/components/lab/ReplayView";

export default function Page() {
  return (
    <Suspense>
      <ReplayView />
    </Suspense>
  );
}

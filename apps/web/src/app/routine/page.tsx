import { Suspense } from "react";
import { RoutineView } from "@/components/work/RoutineView";

export default function Page() {
  return (
    <Suspense>
      <RoutineView />
    </Suspense>
  );
}

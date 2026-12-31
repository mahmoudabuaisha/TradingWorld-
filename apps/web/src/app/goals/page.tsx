import { Suspense } from "react";
import { GoalsView } from "@/components/work/personal";

export default function Page() {
  return (
    <Suspense>
      <GoalsView />
    </Suspense>
  );
}

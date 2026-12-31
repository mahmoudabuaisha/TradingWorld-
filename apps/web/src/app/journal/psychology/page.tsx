import { Suspense } from "react";
import { PsychologyView } from "@/components/journal/PsychologyView";

export default function Page() {
  return (
    <Suspense>
      <PsychologyView />
    </Suspense>
  );
}

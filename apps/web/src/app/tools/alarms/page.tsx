import { Suspense } from "react";
import { AlarmsView } from "@/components/tools/AlarmsView";

export default function Page() {
  return (
    <Suspense>
      <AlarmsView />
    </Suspense>
  );
}

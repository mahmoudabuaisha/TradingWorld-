import { Suspense } from "react";
import { AlertsView } from "@/components/AlertsView";

export default function Page() {
  return (
    <Suspense>
      <AlertsView />
    </Suspense>
  );
}

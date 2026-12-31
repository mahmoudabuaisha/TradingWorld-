import { Suspense } from "react";
import { PlansView } from "@/components/account/PlansView";

export default function Page() {
  return (
    <Suspense>
      <PlansView />
    </Suspense>
  );
}
